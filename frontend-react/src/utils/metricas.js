// Lima está en UTC-5 todo el año (sin horario de verano)
const LIMA_MS = 5 * 3600 * 1000
const DIA_MS = 86400000

/**
 * Impresiones por día para el gráfico de métricas: siempre `dias` días que terminan hoy (fecha de Lima),
 * con cero donde no hubo impresiones. `porDia` es lo que entrega /api/anuncios/{id}/metricas/
 * ([{ dia: 'AAAA-MM-DD', tipo: 'impresion' | 'clic', total }]); los escaneos del QR no se suman.
 */
export function impresionesPorDia(porDia, { ahora = Date.now(), dias = 14 } = {}) {
  const totales = {}
  for (const f of porDia || []) if (f.tipo === 'impresion') totales[f.dia] = (totales[f.dia] || 0) + f.total
  return Array.from({ length: dias }, (_, i) => {
    const fecha = new Date(ahora - LIMA_MS - (dias - 1 - i) * DIA_MS).toISOString().slice(0, 10)
    return { fecha, etiqueta: fecha.slice(8), valor: totales[fecha] || 0, detalle: `${fecha.slice(8)}/${fecha.slice(5, 7)}` }
  })
}
