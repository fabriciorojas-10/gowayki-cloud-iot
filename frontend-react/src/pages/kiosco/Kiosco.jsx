import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { api } from '../../api/cliente'
import { colorRuta, rutaCorta, textoSobre } from '../../utils/espacio'
import './kiosco.css'

const RECARGA_MS = 60000

function Reloj() {
  const [ahora, setAhora] = useState(new Date())
  useEffect(() => {
    const t = setInterval(() => setAhora(new Date()), 1000)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="k-reloj">
      <b>{ahora.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}</b>
      <span>{ahora.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    </div>
  )
}

/**
 * Pantalla del paradero (la abre el agente de la Raspberry Pi en Chromium modo kiosco).
 * Rota los anuncios, muestra las rutas y avisa cada impresión a Django. Si se pierde la red,
 * sigue mostrando la última lista que tenía.
 */
export default function Kiosco() {
  const { id } = useParams()
  const [playlist, setPlaylist] = useState(null)
  const [rutas, setRutas] = useState([])
  const [indice, setIndice] = useState(0)
  const [sinRed, setSinRed] = useState(false)
  const anuncios = playlist?.anuncios || []
  const actual = anuncios.length ? anuncios[indice % anuncios.length] : null
  const videoRef = useRef(null)
  const ultimaImpresion = useRef(null)

  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      try {
        const [pl, rs] = await Promise.all([api.get(`/paraderos/${id}/playlist/`), api.get(`/paraderos/${id}/rutas/`)])
        if (!vivo) return
        setPlaylist(pl.data)
        setRutas(rs.data)
        setSinRed(false)
      } catch {
        if (vivo) setSinRed(true)
      }
    }
    cargar()
    const t = setInterval(cargar, RECARGA_MS)
    return () => { vivo = false; clearInterval(t) }
  }, [id])

  // Cambia de anuncio al terminar su duración y registra la impresión
  useEffect(() => {
    if (!actual) return undefined
    // Una impresión por cada vez que el anuncio sale en pantalla (evita duplicados si el efecto se repite)
    const clave = `${indice}-${actual.id}`
    if (ultimaImpresion.current !== clave) {
      ultimaImpresion.current = clave
      api.post('/eventos/', { anuncio: actual.id, paradero: Number(id), tipo: 'impresion' }).catch(() => {})
    }
    if (actual.tipo === 'video') return undefined // el video avanza con onEnded
    const t = setTimeout(() => setIndice((i) => i + 1), actual.duracion_seg * 1000)
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual?.id, id, indice])

  if (!playlist) {
    return (
      <div className="kiosco k-cargando">
        <img src="/gowayki-go-192.png" alt="" />
        <p>{sinRed ? 'Sin conexión con GoWayki. Reintentando…' : 'Cargando paradero…'}</p>
      </div>
    )
  }

  return (
    <div className="kiosco">
      <header className="k-cab">
        <div className="k-marca"><img src="/gowayki-logo-oscuro.png" alt="GoWayki" /><small>Paradero Digital</small></div>
        <h1>{playlist.paradero.nombre}</h1>
        <Reloj />
      </header>

      <main className="k-cuerpo">
        <section className="k-anuncio">
          {actual ? (
            <>
              {actual.tipo === 'video'
                ? <video key={`${actual.id}-${indice}`} ref={videoRef} src={actual.url} autoPlay muted playsInline onEnded={() => setIndice((i) => i + 1)} onError={() => setIndice((i) => i + 1)} />
                : <img key={`${actual.id}-${indice}`} src={actual.url} alt={actual.titulo} onError={() => setIndice((i) => i + 1)} />}
              {actual.qr_url && (
                <div className="k-qr">
                  <QRCodeSVG value={actual.qr_url} size={256} marginSize={2} level="M" />
                  <span>Escanéame con tu celular</span>
                </div>
              )}
              {actual.patrocinado && <span className="k-patrocinado">Publicidad</span>}
              <div className="k-progreso">
                {anuncios.map((a, i) => <i key={a.id} className={i === indice % anuncios.length ? 'activo' : ''} />)}
              </div>
            </>
          ) : <div className="k-vacio">Bienvenido a GoWayki</div>}
        </section>

        <aside className="k-rutas">
          <h2>Rutas en este paradero</h2>
          {rutas.length ? rutas.slice(0, 9).map((r) => (
            <div key={r.id} className="k-ruta">
              <b style={{ background: colorRuta(r), color: textoSobre(colorRuta(r)) }}>{rutaCorta(r)}</b>
              <div>
                <span>{r.nombre}</span>
                <small>{r.operador_nombre}{r.frecuencia_min ? ` · cada ${r.frecuencia_min} min` : ''}{r.tarifa ? ` · S/ ${Number(r.tarifa).toFixed(2)}` : ''}</small>
              </div>
            </div>
          )) : <p className="k-nota">Sin rutas registradas.</p>}
          {rutas.length > 9 && <p className="k-nota">y {rutas.length - 9} rutas más</p>}
        </aside>
      </main>

      <footer className="k-pie">
        {sinRed ? '⚠ Sin conexión — mostrando la última información' : 'Planifica tu viaje con GoWayki'} · Datos: Trufi Association / OpenStreetMap
      </footer>
    </div>
  )
}
