import { useEffect, useMemo, useRef, useState } from 'react'
import { acentoRuta } from '../../utils/espacio'

const ANCHO = 600

/**
 * Mapa esquemático (SVG, sin teselas: funciona sin internet en la Raspberry) con los trazados
 * reales del GTFS. Dibuja todas las rutas del paradero en tenue y resalta la elegida con el
 * color de su empresa; un micro recorre el trazado y el paradero late en el centro.
 */
export default function MapaRutas({ paradero, rutas, destacada }) {
  // El viewBox toma la proporción real del panel para que el mapa lo llene sin franjas
  const caja = useRef(null)
  const [ALTO, setAlto] = useState(360)
  useEffect(() => {
    const el = caja.current
    if (!el) return undefined
    const medir = () => el.clientWidth && setAlto(Math.round((ANCHO * el.clientHeight) / el.clientWidth) || 360)
    medir()
    const obs = new ResizeObserver(medir)
    obs.observe(el)
    return () => obs.disconnect()
  }, [])

  const geo = useMemo(() => {
    const foco = destacada?.trazado?.length ? destacada.trazado : rutas.flatMap((r) => r.trazado || [])
    const puntos = [...foco, [paradero.lat, paradero.lon]]
    const kx = Math.cos((paradero.lat * Math.PI) / 180) // los grados de longitud se acortan con la latitud
    let [minX, maxX, minY, maxY] = [Infinity, -Infinity, Infinity, -Infinity]
    for (const [lat, lon] of puntos) {
      const x = lon * kx
      minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, -lat); maxY = Math.max(maxY, -lat)
    }
    const margen = 28
    const escala = Math.min((ANCHO - 2 * margen) / (maxX - minX || 1e-3), (ALTO - 2 * margen) / (maxY - minY || 1e-3))
    const dx = (ANCHO - (maxX - minX) * escala) / 2
    const dy = (ALTO - (maxY - minY) * escala) / 2
    const xy = ([lat, lon]) => [dx + (lon * kx - minX) * escala, dy + (-lat - minY) * escala]
    const camino = (trazado) => trazado.map((p, i) => `${i ? 'L' : 'M'}${xy(p).map((n) => n.toFixed(1)).join(' ')}`).join('')
    return { xy, camino }
  }, [paradero, rutas, destacada, ALTO])

  const [px, py] = geo.xy([paradero.lat, paradero.lon])
  const color = destacada ? acentoRuta(destacada) : '#FF6B00'
  const recorrido = destacada?.trazado?.length > 1 ? geo.camino(destacada.trazado) : null
  const inicio = destacada?.trazado?.[0]
  const fin = destacada?.trazado?.[destacada.trazado.length - 1]

  return (
    <div className="mapa-caja" ref={caja}>
    <svg className="mapa-rutas" viewBox={`0 0 ${ANCHO} ${ALTO}`} role="img" aria-label={`Recorrido de la ruta ${destacada?.codigo || ''}`}>
      <defs>
        <pattern id="mapa-cuadricula" width="30" height="30" patternUnits="userSpaceOnUse">
          <path d="M30 0H0V30" fill="none" stroke="#ffffff" strokeOpacity=".05" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width={ANCHO} height={ALTO} fill="url(#mapa-cuadricula)" />
      {rutas.filter((r) => r !== destacada && r.trazado?.length > 1).map((r) => (
        <path key={r.id} d={geo.camino(r.trazado)} fill="none" stroke={acentoRuta(r)} strokeOpacity=".5" strokeWidth="3"
          strokeLinecap="round" strokeLinejoin="round" />
      ))}
      {recorrido && (
        <>
          <path d={recorrido} fill="none" stroke="#fff" strokeWidth="12" strokeLinecap="round" strokeLinejoin="round" />
          <path key={destacada.id} className="mapa-trazo" d={recorrido} fill="none" stroke={color} strokeWidth="7"
            strokeLinecap="round" strokeLinejoin="round" pathLength="1" />
          <circle cx={geo.xy(inicio)[0]} cy={geo.xy(inicio)[1]} r="7" fill="#fff" stroke={color} strokeWidth="4" />
          <rect x={geo.xy(fin)[0] - 8} y={geo.xy(fin)[1] - 8} width="16" height="16" rx="3" fill={color} stroke="#fff" strokeWidth="3" />
          {/* micro que avanza por el recorrido */}
          <g>
            <circle r="9" fill={color} stroke="#fff" strokeWidth="3" />
            <animateMotion dur="9s" repeatCount="indefinite" path={recorrido} />
          </g>
        </>
      )}
      <circle className="mapa-pulso" cx={px} cy={py} r="14" fill="#FF6B00" />
      <circle cx={px} cy={py} r="10" fill="#FF6B00" stroke="#fff" strokeWidth="4" />
      <g transform={`translate(${Math.min(Math.max(px, 70), ANCHO - 70)} ${py > 60 ? py - 26 : py + 38})`}>
        <rect x="-62" y="-15" width="124" height="26" rx="13" fill="#FF6B00" />
        <text textAnchor="middle" y="4" fill="#fff" fontSize="14" fontWeight="800">Estás aquí</text>
      </g>
    </svg>
    </div>
  )
}
