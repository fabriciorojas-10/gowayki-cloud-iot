import { describe, expect, it } from 'vitest'
import { lista, mensajeError } from '../api/cliente'

const error = (status, data) => ({ response: { status, data } })

describe('mensajes de error de la API en español', () => {
  it('sin respuesta: problema de conexión', () => {
    expect(mensajeError(new Error('Network Error'))).toMatch(/conexión/)
  })

  it('usa el detalle de DRF', () => {
    expect(mensajeError(error(403, { detail: 'Solo el administrador.' }))).toBe('Solo el administrador.')
  })

  it('une los errores por campo y deja los generales sin nombre de campo', () => {
    const msg = mensajeError(error(400, { brillo_ahorro: ['Muy alto.'], non_field_errors: ['Revisa los datos.'] }))
    expect(msg).toBe('brillo ahorro: Muy alto. · Revisa los datos.')
  })

  it('una página de error (HTML) no se muestra tal cual', () => {
    expect(mensajeError(error(502, '<html>Bad gateway</html>'))).toBe('Error 502')
  })
})

describe('listas paginadas de DRF', () => {
  it('devuelve siempre un arreglo', () => {
    expect(lista([1, 2])).toEqual([1, 2])
    expect(lista({ count: 1, results: [3] })).toEqual([3])
    expect(lista(null)).toEqual([])
  })
})
