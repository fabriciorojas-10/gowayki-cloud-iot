"""
Identidad visual de las empresas de transporte de Arequipa para el Paradero Digital.

Cada corredor tiene el color de su flota (el mismo route_color del GTFS de Trufi), un color
de acento que se lee bien sobre fondo claro (para el trazado en el mapa y los textos) y las
ilustraciones de sus micros. Las ilustraciones están en frontend-react/public/micros/<slug>.webp
y se dibujaron a partir de fotos reales de cada micro.
"""
import re

# clave del corredor -> datos de la empresa
CORREDORES = {
    'C2': {'empresa': 'Cono Norte', 'color': '#DBD9D1', 'acento': '#15803D', 'micro': 'c2_cono_norte_t'},
    'C3': {'empresa': 'Transcayma', 'color': '#FEDD00', 'acento': '#A16207', 'micro': 'c3_transcayma_embajada'},
    'C4': {'empresa': 'Unión AQP', 'color': '#FF6900', 'acento': '#EA580C', 'micro': 'c4_union_aqp_7a_huarangal'},
    'C5': {'empresa': 'EtraBus', 'color': '#FF0000', 'acento': '#DC2626', 'micro': None},
    'C6': {'empresa': 'Unión Grau', 'color': '#AFA96E', 'acento': '#857B2E', 'micro': 'c6_union_grau_a'},
    'C7': {'empresa': 'AQP Masivo', 'color': '#8D4925', 'acento': '#8D4925', 'micro': 'c7_aqpmasivo_05'},
    'C8': {'empresa': 'Bus Characato', 'color': '#00C996', 'acento': '#047857', 'micro': 'c8_bus_characato_t_quequena'},
    'C9': {'empresa': 'Emarsistran', 'color': '#10069F', 'acento': '#10069F', 'micro': 'c9_emarsistran_4_de_octubre_cayma'},
    'C10': {'empresa': 'MegaBus AQP', 'color': '#DF1995', 'acento': '#BE185D', 'micro': 'c10_megabus_a'},
    'C11': {'empresa': 'Cotum', 'color': '#2F4F4F', 'acento': '#2F4F4F', 'micro': None},
    'ALBOTRAN': {'empresa': 'Albotran', 'color': '#FFFFFF', 'acento': '#1D4ED8', 'micro': 'albotran_sin_letra'},
    'CHIGUATA': {'empresa': 'Chiguata Express', 'color': '#FFFFFF', 'acento': '#0369A1', 'micro': 'chiguata_p'},
}

# (corredor, código de la ruta) -> micro. Un código terminado en '*' vale para todas las
# variantes con ese prefijo ("7A: Huarangal", "7A: Mirador"...).
MICROS = {
    'ALBOTRAN': {'CB': 'albotran_cb', 'F2': 'albotran_f2', 'R': 'albotran_r',
                 'S: Terminal Terrestre': 'albotran_s_terminal_terrestre'},
    'C2': {'A': 'c2_cono_norte_a', 'C': 'c2_cono_norte_c', 'T': 'c2_cono_norte_t', 'Cettar': 'c2_cono_norte_cettar',
           'CIMA S': 'c2_cono_norte_cima_s', 'CIMA*': 'c2_cono_norte_cima'},
    'C3': {'Embajada': 'c3_transcayma_embajada'},
    'C4': {'7A*': 'c4_union_aqp_7a_huarangal', 'A15': 'c4_union_aqp_a15', 'B: Juan XXIII': 'c4_union_aqp_b_juan_xxiii',
           'B: Miraflores (Salvador)': 'c4_union_aqp_b_miraflores_salvador',
           'B: Miraflores (Tomasa)': 'c4_union_aqp_b_miraflores_salvador',
           'D': 'c4_union_aqp_d', 'D (Huaranguillo)': 'c4_union_aqp_d',
           'Gráficos*': 'c4_union_aqp_graficos_b_p_polanco'},
    'C6': {'A': 'c6_union_grau_a'},
    'C7': {'5': 'c7_aqpmasivo_05', 'B': 'c7_aqpmasivo_b'},
    'C8': {'T: Quequeña': 'c8_bus_characato_t_quequena', 'T: San Antonio': 'c8_bus_characato_t_san_antonio'},
    'C9': {'4 de octubre*': 'c9_emarsistran_4_de_octubre_cayma', 'Alto Libertad': 'c9_emarsistran_alto_libertad'},
    'C10': {'A': 'c10_megabus_la_mansion_del_fundador', 'D': 'c10_megabus_d', 'M': 'c10_megabus_m',
            '38': 'c10_megabus_38', 'Tiabaya - Goyeneche': 'c10_megabus_tiabaya_goyeneche'},
    'CHIGUATA': {'P': 'chiguata_p'},
}

SIN_CORREDOR = {'empresa': '', 'color': '#FF6B00', 'acento': '#C2410C', 'micro': None}


def clave_corredor(nombre_operador):
    """'C4 - Unión Aqp' -> 'C4'; 'Albotran' -> 'ALBOTRAN'."""
    m = re.match(r'\s*C\s*-?\s*(\d+)\b', nombre_operador or '')
    if m:
        return f'C{int(m.group(1))}'
    return (nombre_operador or '').strip().split(' ')[0].upper()


def corredor(nombre_operador):
    clave = clave_corredor(nombre_operador)
    datos = CORREDORES.get(clave, SIN_CORREDOR)
    etiqueta = f'C-{clave[1:]}' if clave in CORREDORES and clave[1:].isdigit() else ''
    return {'clave': clave, 'etiqueta': etiqueta, 'empresa': datos['empresa'] or (nombre_operador or ''),
            'color': datos['color'], 'acento': datos['acento']}


def micro_de(nombre_operador, codigo):
    """Slug de la ilustración del micro de una ruta (o la de su empresa, o None)."""
    clave = clave_corredor(nombre_operador)
    tabla = MICROS.get(clave, {})
    codigo = (codigo or '').strip()
    if codigo in tabla:
        return tabla[codigo]
    for patron, slug in tabla.items():
        if patron.endswith('*') and codigo.startswith(patron[:-1]):
            return slug
    return CORREDORES.get(clave, SIN_CORREDOR)['micro']


def extremos(nombre_largo):
    """'C-4 Bus "7A: Huarangal": Av. Salaverry → Huarangal' -> ('Av. Salaverry', 'Huarangal')."""
    texto = re.sub(r'^.*?Bus\s+(".*?"|\S+):\s*', '', nombre_largo or '')
    partes = [p.strip() for p in texto.split('→') if p.strip()]
    if len(partes) >= 2:
        return partes[0], partes[-1]
    return '', texto.strip()
