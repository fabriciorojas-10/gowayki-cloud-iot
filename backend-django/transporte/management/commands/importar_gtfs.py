"""
Importa el GTFS de Arequipa (Trufi Association, licencia ODbL) a la base de datos.

    python manage.py importar_gtfs                 # descarga el zip oficial
    python manage.py importar_gtfs --zip ruta.zip  # usa un archivo local

Es idempotente: si se vuelve a ejecutar, actualiza nombres y coordenadas sin perder
qué paraderos tienen pantalla ni quién los administra.
"""
import csv
import io
import zipfile
from collections import defaultdict
from datetime import time

import requests
from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import transaction

from transporte.models import Operador, Paradero, Ruta, RutaParadero

COLORES = ['#FF6B00', '#C2410C', '#2563EB', '#059669', '#D97706', '#7C3AED', '#DB2777', '#0891B2', '#65A30D', '#EA580C']


def hora(texto):
    """'05:30:00' -> time(5, 30). Las horas GTFS pueden pasar de 24 (servicio de madrugada)."""
    h, m, *_ = (int(x) for x in texto.split(':'))
    return time(min(h, 23), m if h < 24 else 59)


def simplificar(puntos, eps=0.00008):
    """Douglas-Peucker para que el recorrido pese poco en la API."""
    if len(puntos) < 3:
        return puntos
    (x1, y1), (x2, y2) = puntos[0], puntos[-1]
    dx, dy = x2 - x1, y2 - y1
    norma = (dx * dx + dy * dy) ** 0.5 or 1e-12
    idx, dmax = 0, 0.0
    for i in range(1, len(puntos) - 1):
        x0, y0 = puntos[i]
        d = abs(dy * x0 - dx * y0 + x2 * y1 - y2 * x1) / norma
        if d > dmax:
            idx, dmax = i, d
    if dmax > eps:
        return simplificar(puntos[:idx + 1], eps)[:-1] + simplificar(puntos[idx:], eps)
    return [puntos[0], puntos[-1]]


class Command(BaseCommand):
    help = 'Importa rutas y paraderos de Arequipa desde el GTFS de Trufi'

    def add_arguments(self, parser):
        parser.add_argument('--zip', help='Ruta a un city.gtfs.zip local')

    def leer(self, z, nombre):
        if nombre not in z.namelist():
            return []
        return list(csv.DictReader(io.TextIOWrapper(z.open(nombre), 'utf-8-sig')))

    @transaction.atomic
    def handle(self, *args, **opts):
        if opts.get('zip'):
            datos = open(opts['zip'], 'rb').read()
        else:
            self.stdout.write(f'Descargando {settings.GTFS_ZIP_URL} ...')
            r = requests.get(settings.GTFS_ZIP_URL, timeout=60)
            r.raise_for_status()
            datos = r.content
        z = zipfile.ZipFile(io.BytesIO(datos))

        # Operadores y su tarifa
        tarifas = {f['agency_id']: f['price'] for f in self.leer(z, 'fare_attributes.txt') if f.get('agency_id')}
        operadores = {}
        for a in self.leer(z, 'agency.txt'):
            op, _ = Operador.objects.update_or_create(
                gtfs_id=a['agency_id'],
                defaults={'nombre': a['agency_name'][:150], 'url': a.get('agency_url', '')[:200],
                          'tarifa': tarifas.get(a['agency_id']) or None})
            operadores[a['agency_id']] = op

        # Paraderos (crear nuevos y actualizar existentes en bloque)
        existentes = {p.gtfs_id: p for p in Paradero.objects.all()}
        nuevos, cambiados = [], []
        for s in self.leer(z, 'stops.txt'):
            nombre = (s.get('stop_name') or 'Paradero').strip()[:200]
            lat, lon = float(s['stop_lat']), float(s['stop_lon'])
            p = existentes.get(s['stop_id'])
            if p:
                p.nombre, p.lat, p.lon, p.descripcion = nombre, lat, lon, (s.get('stop_desc') or '')[:255]
                cambiados.append(p)
            else:
                nuevos.append(Paradero(gtfs_id=s['stop_id'], nombre=nombre, lat=lat, lon=lon,
                                       descripcion=(s.get('stop_desc') or '')[:255]))
        Paradero.objects.bulk_create(nuevos, batch_size=2000)
        Paradero.objects.bulk_update(cambiados, ['nombre', 'lat', 'lon', 'descripcion'], batch_size=2000)
        paraderos = {p.gtfs_id: p.id for p in Paradero.objects.only('id', 'gtfs_id')}

        # Recorridos (shapes), viajes, frecuencias y orden de paradas
        formas = defaultdict(list)
        for pt in self.leer(z, 'shapes.txt'):
            formas[pt['shape_id']].append((int(pt['shape_pt_sequence']), float(pt['shape_pt_lat']), float(pt['shape_pt_lon'])))
        viajes = self.leer(z, 'trips.txt')
        viaje_por_ruta = {}
        for t in viajes:
            viaje_por_ruta.setdefault(t['route_id'], t)
        frec = defaultdict(list)
        horario = {}
        ruta_de_viaje = {t['trip_id']: t['route_id'] for t in viajes}
        for f in self.leer(z, 'frequencies.txt'):
            if f['trip_id'] in ruta_de_viaje:
                rid = ruta_de_viaje[f['trip_id']]
                frec[rid].append(int(f['headway_secs']))
                ini, fin = hora(f['start_time']), hora(f['end_time'])
                previo = horario.get(rid)
                horario[rid] = (min(previo[0], ini), max(previo[1], fin)) if previo else (ini, fin)
        paradas_viaje = defaultdict(list)
        primeros = {t['trip_id'] for t in viaje_por_ruta.values()}
        for st in self.leer(z, 'stop_times.txt'):
            if st['trip_id'] in primeros:
                paradas_viaje[st['trip_id']].append((int(st['stop_sequence']), st['stop_id']))

        rutas_csv = self.leer(z, 'routes.txt')
        RutaParadero.objects.filter(ruta__gtfs_id__in=[r['route_id'] for r in rutas_csv]).delete()
        enlaces = []
        for i, r in enumerate(rutas_csv):
            viaje = viaje_por_ruta.get(r['route_id'])
            puntos = []
            if viaje and viaje.get('shape_id') in formas:
                puntos = [[round(la, 6), round(lo, 6)] for _, la, lo in sorted(formas[viaje['shape_id']])]
                puntos = simplificar(puntos)
            color = r.get('route_color', '').strip()
            color = f'#{color}' if len(color) == 6 else COLORES[i % len(COLORES)]
            heads = frec.get(r['route_id'])
            ruta, _ = Ruta.objects.update_or_create(
                gtfs_id=r['route_id'],
                defaults={'operador': operadores.get(r.get('agency_id')) or next(iter(operadores.values())),
                          'codigo': (r.get('route_short_name') or r['route_id'])[:60],
                          'nombre': (r.get('route_long_name') or '')[:255], 'color': color.upper(),
                          'frecuencia_min': round(sum(heads) / len(heads) / 60) if heads else None,
                          'servicio_inicio': horario.get(r['route_id'], (None, None))[0],
                          'servicio_fin': horario.get(r['route_id'], (None, None))[1],
                          'trazado': puntos})
            if viaje:
                orden = 0
                vistos = set()
                for _, stop_id in sorted(paradas_viaje[viaje['trip_id']]):
                    pid = paraderos.get(stop_id)
                    if pid and pid not in vistos:
                        orden += 1
                        vistos.add(pid)
                        enlaces.append(RutaParadero(ruta=ruta, paradero_id=pid, orden=orden))
        RutaParadero.objects.bulk_create(enlaces, batch_size=5000)

        self.stdout.write(self.style.SUCCESS(
            f'GTFS importado: {len(operadores)} operadores, {len(rutas_csv)} rutas, '
            f'{len(paraderos)} paraderos, {len(enlaces)} paradas en recorridos.'))
