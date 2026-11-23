import { describe, expect, it } from 'vitest'
import { impresionesPorDia } from '../utils/metricas'

// 19/11/2026 10:00 en Lima (UTC-5) = 15:00 UTC
const AHORA = Date.UTC(2026, 10, 19, 15, 0)

describe('impresiones de los últimos días (gráfico de métricas)', () => {
  it('trae siempre 14 días, terminando hoy, con ceros donde no hubo nada', () => {
    const dias = impresionesPorDia([], { ahora: AHORA })
    expect(dias).toHaveLength(14)
    expect(dias.at(-1).fecha).toBe('2026-11-19')
    expect(dias[0].fecha).toBe('2026-11-06')
    expect(dias.every((d) => d.valor === 0)).toBe(true)
  })

  it('suma solo impresiones (los escaneos del QR van aparte)', () => {
    const porDia = [
      { dia: '2026-11-19', tipo: 'impresion', total: 5 },
      { dia: '2026-11-19', tipo: 'clic', total: 2 },
      { dia: '2026-11-18', tipo: 'impresion', total: 3 },
    ]
    const dias = impresionesPorDia(porDia, { ahora: AHORA })
    expect(dias.at(-1).valor).toBe(5)
    expect(dias.at(-2).valor).toBe(3)
  })

  it('usa la fecha de Lima: a las 9 p. m. de Lima ya es mañana en UTC, pero sigue siendo hoy', () => {
    const nueveDeLaNoche = Date.UTC(2026, 10, 20, 2, 0) // 19/11 21:00 en Lima
    expect(impresionesPorDia([], { ahora: nueveDeLaNoche }).at(-1).fecha).toBe('2026-11-19')
  })

  it('etiqueta con el número de día y detalle dd/mm', () => {
    const hoy = impresionesPorDia([], { ahora: AHORA }).at(-1)
    expect(hoy.etiqueta).toBe('19')
    expect(hoy.detalle).toBe('19/11')
  })
})
