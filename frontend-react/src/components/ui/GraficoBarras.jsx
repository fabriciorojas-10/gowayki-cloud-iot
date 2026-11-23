/**
 * Gráfico de barras sin librerías. datos: [{ etiqueta, valor, detalle? }].
 * `formato` convierte el valor en el texto que se ve sobre la barra y en el título.
 */
export default function GraficoBarras({ datos, formato = (v) => v, alto = 150 }) {
  const maximo = Math.max(1, ...datos.map((d) => Number(d.valor) || 0))
  return (
    <div className="grafico" style={{ '--alto': `${alto}px` }} role="img"
      aria-label={datos.map((d) => `${d.etiqueta}: ${formato(d.valor)}`).join(', ')}>
      {datos.map((d, i) => {
        const v = Number(d.valor) || 0
        return (
          <div key={i} className={`grafico-col ${v ? '' : 'cero'}`} title={`${d.detalle || d.etiqueta}: ${formato(d.valor)}`}>
            <span className="grafico-valor">{v ? formato(d.valor) : ''}</span>
            <div className="grafico-barra" style={{ height: `${Math.max(v ? 4 : 1.5, (v / maximo) * 100)}%` }} />
            <small>{d.etiqueta}</small>
          </div>
        )
      })}
    </div>
  )
}
