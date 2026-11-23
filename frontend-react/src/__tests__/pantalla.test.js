import { afterEach, describe, expect, it, vi } from 'vitest'
import { crearInactividad, modoPantalla } from '../utils/pantalla'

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
