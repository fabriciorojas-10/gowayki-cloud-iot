import { describe, expect, it } from 'vitest'
import { bordeRuta, calleCorta, colorRuta, rutaCorta, soles, textoSobre } from '../utils/espacio'

describe('colores de las rutas', () => {
  it('el texto sobre un micro blanco va oscuro y sobre uno oscuro va blanco', () => {
    expect(textoSobre('#FFFFFF')).toBe('#111827')
    expect(textoSobre('#1d4ed8')).toBe('#fff')
    expect(textoSobre('#fff')).toBe('#fff') // color corto o raro: blanco por defecto
  })

  it('normaliza el color del GTFS y usa gris si no hay', () => {
    expect(colorRuta({ color: 'E11D48' })).toBe('#E11D48')
    expect(colorRuta({ color: '#E11D48' })).toBe('#E11D48')
    expect(colorRuta({})).toBe('#475569')
  })

  it('un micro blanco usa el color de sus franjas como borde para no perderse', () => {
    const albotran = { color: 'FFFFFF', corredor: { acento: '#1d4ed8' } }
    expect(bordeRuta(albotran)).toBe('#1d4ed8')
    expect(bordeRuta({ color: 'E11D48' })).toBe('#E11D48')
  })
})

describe('textos cortos para la pantalla', () => {
  it('código de la ruta sin el nombre', () => {
    expect(rutaCorta({ codigo: '7A: Huarangal' })).toBe('7A')
    expect(rutaCorta({ codigo: 'Congata' })).toBe('Congata')
    expect(rutaCorta({})).toBe('•')
  })

  it('abrevia avenidas y calles', () => {
    expect(calleCorta('Avenida Mariscal Castilla')).toBe('Av. Mariscal Castilla')
    expect(calleCorta('Calle Mercaderes')).toBe('Ca. Mercaderes')
    expect(calleCorta('Puente Grau')).toBe('Puente Grau')
  })

  it('precios en soles con dos decimales', () => {
    expect(soles(49.9)).toMatch(/^S\/ 49[.,]90$/)
    expect(soles('129.90')).toMatch(/^S\/ 129[.,]90$/)
    expect(soles(null)).toMatch(/^S\/ 0[.,]00$/)
  })
})
