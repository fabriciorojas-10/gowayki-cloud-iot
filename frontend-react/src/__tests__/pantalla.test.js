import { afterEach, describe, expect, it, vi } from 'vitest'
import { crearInactividad, modoPantalla, paginaSiguiente, vistaRutas } from '../utils/pantalla'

describe('modo de la pantalla del paradero', () => {
  it('por defecto es el monitor: anuncios siempre a la vista', () => {
    expect(modoPantalla('')).toEqual({ tablet: false, esperaSeg: 15 })
  })

  it('?pantalla=tablet muestra solo rutas y los anuncios tras 15 s sin tocar', () => {
    expect(modoPantalla('?pantalla=tablet')).toEqual({ tablet: true, esperaSeg: 15 })
  })

  it('la espera se puede ajustar, dentro de un rango razonable', () => {
    expect(modoPantalla('?pantalla=tablet&espera=30').esperaSeg).toBe(30)
    expect(modoPantalla('?pantalla=tablet&espera=1').esperaSeg).toBe(5)
    expect(modoPantalla('?pantalla=tablet&espera=99999').esperaSeg).toBe(600)
    expect(modoPantalla('?pantalla=tablet&espera=hola').esperaSeg).toBe(15)
  })
})

describe('inactividad de la tablet', () => {
  afterEach(() => vi.useRealTimers())

  it('pasa a anuncios cuando nadie toca la pantalla durante la espera', () => {
    vi.useFakeTimers()
    const cambios = []
    const ina = crearInactividad(15, (v) => cambios.push(v))
    ina.iniciar()
    vi.advanceTimersByTime(14000)
    expect(cambios).toEqual([])
    vi.advanceTimersByTime(1000)
    expect(cambios).toEqual([true])
    ina.detener()
  })

  it('un toque vuelve a las rutas y reinicia la cuenta', () => {
    vi.useFakeTimers()
    const cambios = []
    const ina = crearInactividad(15, (v) => cambios.push(v))
    ina.iniciar()
    vi.advanceTimersByTime(15000)   // anuncios
    ina.toque()                     // alguien toca: vuelve a rutas
    expect(cambios).toEqual([true, false])
    vi.advanceTimersByTime(10000)
    ina.toque()                     // sigue usándola: no hay anuncios
    vi.advanceTimersByTime(10000)
    expect(cambios).toEqual([true, false])
    vi.advanceTimersByTime(5000)    // 15 s desde el último toque
    expect(cambios).toEqual([true, false, true])
    ina.detener()
  })

  it('detener cancela la cuenta (al salir de la página)', () => {
    vi.useFakeTimers()
    const cambios = []
    const ina = crearInactividad(15, (v) => cambios.push(v))
    ina.iniciar()
    ina.detener()
    vi.advanceTimersByTime(60000)
    expect(cambios).toEqual([])
  })
})

describe('rutas de la tablet: automático o elegidas con el dedo', () => {
  const rutas = Array.from({ length: 7 }, (_, i) => ({ id: i + 1, en_servicio: i !== 1 }))

  it('en automático rota la destacada entre las que están en servicio y pasa de página cada 2 cambios', () => {
    const v0 = vistaRutas({ rutas, foco: 0, porPagina: 3 })
    expect(v0.destacada.id).toBe(1)
    expect(v0.pagina).toBe(0)
    expect(v0.visibles.map((r) => r.id)).toEqual([1, 2, 3])
    expect(v0.paginas).toBe(3)
    expect(vistaRutas({ rutas, foco: 1, porPagina: 3 }).destacada.id).toBe(3) // la 2 está fuera de servicio
    expect(vistaRutas({ rutas, foco: 2, porPagina: 3 }).pagina).toBe(1)
  })

  it('al tocar un micro, ese queda destacado aunque siga corriendo el reloj', () => {
    const v = vistaRutas({ rutas, foco: 5, porPagina: 3, manual: { rutaId: 2, pagina: 0 } })
    expect(v.destacada.id).toBe(2)
    expect(v.pagina).toBe(0)
  })

  it('las flechas cambian de página y dan la vuelta', () => {
    expect(vistaRutas({ rutas, foco: 0, porPagina: 3, manual: { pagina: 2 } }).visibles.map((r) => r.id)).toEqual([7])
    expect(paginaSiguiente(2, 3, +1)).toBe(0)
    expect(paginaSiguiente(0, 3, -1)).toBe(2)
  })

  it('si la ruta elegida ya no existe, vuelve al automático', () => {
    expect(vistaRutas({ rutas, foco: 0, porPagina: 3, manual: { rutaId: 99, pagina: 0 } }).destacada.id).toBe(1)
  })

  it('sin rutas no falla', () => {
    expect(vistaRutas({ rutas: [], foco: 3, porPagina: 3 })).toEqual({ destacada: null, pagina: 0, paginas: 1, visibles: [] })
  })
})
