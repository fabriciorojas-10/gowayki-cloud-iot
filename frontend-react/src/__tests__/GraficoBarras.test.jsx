import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import GraficoBarras from '../components/ui/GraficoBarras'

const alturas = (html) => [...html.matchAll(/class="grafico-barra" style="height:([\d.]+)%"/g)].map((m) => Number(m[1]))

describe('GraficoBarras', () => {
  it('la barra más alta llena el gráfico y las demás son proporcionales', () => {
    const html = renderToStaticMarkup(<GraficoBarras datos={[{ etiqueta: 'a', valor: 10 }, { etiqueta: 'b', valor: 5 }]} />)
    expect(alturas(html)).toEqual([100, 50])
  })

  it('un día en cero se ve como una línea gris y sin número', () => {
    const html = renderToStaticMarkup(<GraficoBarras datos={[{ etiqueta: 'a', valor: 0 }, { etiqueta: 'b', valor: 3 }]} />)
    expect(html).toContain('grafico-col cero')
    expect(alturas(html)[0]).toBeLessThan(4)
  })

  it('describe los datos para lectores de pantalla con el formato dado', () => {
    const html = renderToStaticMarkup(<GraficoBarras formato={(v) => `S/ ${v}`} datos={[{ etiqueta: 'nov', valor: 49.9 }]} />)
    expect(html).toContain('aria-label="nov: S/ 49.9"')
  })

  it('acepta etiquetas repetidas (dos meses con el mismo nombre en años distintos)', () => {
    const html = renderToStaticMarkup(<GraficoBarras datos={[{ etiqueta: 'nov', valor: 1 }, { etiqueta: 'nov', valor: 2 }]} />)
    expect(alturas(html)).toHaveLength(2)
  })
})
