import { useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { api } from '../../api/cliente'
import MapaRutas from '../../components/rutas/MapaRutas'
import Micro from '../../components/rutas/Micro'
import { acentoRuta, bordeRuta, calleCorta, colorRuta, rutaCorta, soles, textoSobre } from '../../utils/espacio'
import './kiosco.css'
import Icono from '../../components/ui/Icono'
import { crearInactividad, modoPantalla, paginaSiguiente, vistaRutas } from '../../utils/pantalla'

const RECARGA_MS = 60000
const DESTACADA_MS = 9000
const POR_PAGINA = 6

const hhmm = (t) => (t ? t.slice(0, 5) : '')

function Chip({ ruta, grande = false }) {
  const fondo = colorRuta(ruta)
  return (
    <b className={`k-chip ${grande ? 'k-chip-grande' : ''} ${rutaCorta(ruta).length > 4 ? 'k-chip-largo' : ''}`} style={{ background: fondo, color: textoSobre(fondo), borderColor: bordeRuta(ruta) }}>
      {rutaCorta(ruta)}
    </b>
  )
}

// Cuánto falta (estimado con la frecuencia del GTFS; no hay GPS en los micros)
function Pasada({ ruta }) {
  if (!ruta.en_servicio) return <span className="k-pasada k-fuera">Fuera de horario{ruta.servicio_inicio ? ` · desde ${hhmm(ruta.servicio_inicio)}` : ''}</span>
  if (ruta.proxima_min == null) return <span className="k-pasada">En servicio</span>
  return <span className="k-pasada">~{ruta.proxima_min} <small>min</small></span>
}

// Tarjeta grande de la ruta en foco: micro de la empresa, destino, recorrido y por dónde sigue
function RutaDestacada({ ruta, paradero, rutas }) {
  const acento = acentoRuta(ruta)
  return (
    <section className="k-destacada" style={{ '--c': colorRuta(ruta), '--a': acento }}>
      <div key={ruta.id} className="k-dest-cab">
        <Micro ruta={ruta} className="k-dest-micro" />
        <div className="k-dest-info">
          <div className="k-dest-linea"><Chip ruta={ruta} grande /><span>{ruta.corredor?.etiqueta} {ruta.corredor?.empresa}</span></div>
          <h2>→ {ruta.destino || ruta.nombre}</h2>
          {ruta.origen && <p>Desde {ruta.origen}</p>}
          <div className="k-dest-datos">
            <Pasada ruta={ruta} />
            <span>{ruta.frecuencia_min ? `cada ${ruta.frecuencia_min} min` : ''}{ruta.tarifa ? ` · ${soles(ruta.tarifa)}` : ''}</span>
          </div>
        </div>
      </div>
      <MapaRutas paradero={paradero} rutas={rutas} destacada={ruta} />
      {ruta.pasa_por?.length > 0 && (
        <div className="k-sigue">
          <small>Sigue por</small>
          <ol>
            {ruta.pasa_por.map((c, i) => <li key={i}>{calleCorta(c)}</li>)}
            <li className="k-sigue-fin">{ruta.destino}</li>
          </ol>
        </div>
      )}
    </section>
  )
}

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
  // ?hora=07:30 simula otra hora del día (para mostrar la pantalla de día en una demo nocturna)
  const horaSimulada = new URLSearchParams(window.location.search).get('hora') || undefined
  // La Raspberry vinculada abre la pantalla con ?k=<clave>: solo así cuentan las impresiones
  const clavePantalla = new URLSearchParams(window.location.search).get('k') || undefined
  // ?pantalla=tablet: solo rutas; los anuncios salen a pantalla completa tras unos segundos sin tocarla
  const [{ tablet, esperaSeg }] = useState(() => modoPantalla(window.location.search))
  const [enAnuncios, setEnAnuncios] = useState(false)
  // Tablet: lo que eligió la persona con el dedo ({ rutaId, pagina }); vuelve al automático con los anuncios
  const [manual, setManual] = useState(null)
  const [playlist, setPlaylist] = useState(null)
  const [tablero, setTablero] = useState(null)
  const [indice, setIndice] = useState(0)
  const [foco, setFoco] = useState(0)
  const [sinRed, setSinRed] = useState(false)
  const anuncios = playlist?.anuncios || []
  const actual = anuncios.length ? anuncios[indice % anuncios.length] : null
  const videoRef = useRef(null)
  const ultimaImpresion = useRef(null)
  // En la tablet el anuncio solo corre (y cuenta impresiones) mientras está en pantalla
  const anuncioVisible = !tablet || enAnuncios

  useEffect(() => {
    if (!tablet) return undefined
    const ina = crearInactividad(esperaSeg, setEnAnuncios)
    const toque = () => ina.toque()
    const eventos = ['pointerdown', 'touchstart', 'keydown', 'wheel']
    eventos.forEach((e) => window.addEventListener(e, toque, { passive: true }))
    ina.iniciar()
    return () => {
      ina.detener()
      eventos.forEach((e) => window.removeEventListener(e, toque))
    }
  }, [tablet, esperaSeg])

  useEffect(() => {
    let vivo = true
    const cargar = async () => {
      try {
        const [pl, tb] = await Promise.all([api.get(`/paraderos/${id}/playlist/`), api.get(`/paraderos/${id}/tablero/`, { params: { hora: horaSimulada } })])
        if (!vivo) return
        setPlaylist(pl.data)
        setTablero(tb.data)
        setSinRed(false)
      } catch {
        if (vivo) setSinRed(true)
      }
    }
    cargar()
    const t = setInterval(cargar, RECARGA_MS)
    return () => { vivo = false; clearInterval(t) }
  }, [id, horaSimulada])

  // La ruta en foco va rotando (primero las que están en servicio, ya vienen ordenadas)
  const rutas = tablero?.rutas || []
  useEffect(() => {
    const t = setInterval(() => setFoco((f) => f + 1), DESTACADA_MS)
    return () => clearInterval(t)
  }, [])
  // En la tablet vertical caben 3 micros por fila; en el monitor, 6
  const { destacada, pagina, paginas, visibles } = vistaRutas({ rutas, foco, porPagina: tablet ? 3 : POR_PAGINA, manual })
  useEffect(() => { if (enAnuncios) setManual(null) }, [enAnuncios])
  const elegirRuta = (r) => setManual({ rutaId: r.id, pagina })
  const cambiarPagina = (paso) => setManual((m) => ({ rutaId: m?.rutaId ?? null, pagina: paginaSiguiente(pagina, paginas, paso) }))

  // Cambia de anuncio al terminar su duración y registra la impresión
  useEffect(() => {
    if (!actual || !anuncioVisible) return undefined
    // Una impresión por cada vez que el anuncio sale en pantalla (evita duplicados si el efecto se repite)
    const clave = `${indice}-${actual.id}`
    if (ultimaImpresion.current !== clave) {
      ultimaImpresion.current = clave
      api.post('/eventos/', { anuncio: actual.id, paradero: Number(id), tipo: 'impresion', clave: clavePantalla }).catch(() => {})
    }
    if (actual.tipo === 'video') return undefined // el video avanza con onEnded
    const t = setTimeout(() => setIndice((i) => i + 1), actual.duracion_seg * 1000)
    return () => clearTimeout(t)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [actual?.id, id, indice, anuncioVisible])

  if (!playlist) {
    return (
      <div className="kiosco k-cargando">
        <img src="/gowayki-go-192.png" alt="" />
        <p>{sinRed ? 'Sin conexión con GoWayki. Reintentando…' : 'Cargando paradero…'}</p>
      </div>
    )
  }

  const anuncio = actual ? (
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
        {anuncios.map((a, i) => <i key={i} className={i === indice % anuncios.length ? 'activo' : ''} />)}
      </div>
    </>
  ) : <div className="k-vacio">Bienvenido a GoWayki</div>

  return (
    <div className={`kiosco${tablet ? ' k-modo-tablet' : ''}`}>
      {tablet && enAnuncios && actual && (
        <div className="k-pantalla-anuncio" role="button" aria-label="Toca para ver las rutas">
          <section className="k-anuncio">
            {/* Fondo difuminado del mismo anuncio: el anuncio se ve completo (sin recortes) sea cual sea su formato */}
            {actual.tipo !== 'video' && <div key={`fondo-${actual.id}`} className="k-anuncio-fondo" style={{ backgroundImage: `url("${actual.url}")` }} />}
            {anuncio}
          </section>
          <p className="k-volver">Toca la pantalla para ver las rutas</p>
        </div>
      )}
      <header className="k-cab">
        <div className="k-marca"><img src="/gowayki-logo-oscuro.png" alt="GoWayki" /><small>Paradero Digital</small></div>
        <h1>{playlist.paradero.nombre}</h1>
        <Reloj />
      </header>

      <main className="k-cuerpo">
        <div className="k-izquierda">
          {!tablet && <section className="k-anuncio">{anuncio}</section>}

          <section className="k-tablero">
            <div className="k-tablero-cab">
              <h2>Micros que pasan por aquí</h2>
              {tablet && paginas > 1 ? (
                <div className="k-paginador">
                  <button type="button" onClick={() => cambiarPagina(-1)} aria-label="Micros anteriores">‹</button>
                  <span>{pagina + 1}/{paginas}</span>
                  <button type="button" onClick={() => cambiarPagina(+1)} aria-label="Más micros">›</button>
                </div>
              ) : <span>{rutas.length} rutas{paginas > 1 ? ` · ${pagina + 1}/${paginas}` : ''}</span>}
            </div>
            {rutas.length ? (
              <div key={pagina} className="k-fila">
                {visibles.map((r) => (
                  <article key={r.id} className={`k-tarjeta ${r === destacada ? 'activa' : ''} ${r.en_servicio ? '' : 'apagada'}`}
                    style={{ '--c': colorRuta(r), '--a': acentoRuta(r) }}
                    {...(tablet ? { role: 'button', tabIndex: 0, onClick: () => elegirRuta(r), 'aria-label': `Ver la ruta ${r.codigo || r.nombre}` } : {})}>
                    <Micro ruta={r} className="k-tarjeta-micro" />
                    <div className="k-tarjeta-pie">
                      <div className="k-tarjeta-fila"><Chip ruta={r} /><Pasada ruta={r} /></div>
                      <b>→ {r.destino || r.nombre}</b>
                      <small>{[r.corredor?.etiqueta, r.corredor?.empresa].filter(Boolean).join(' · ')}</small>
                    </div>
                  </article>
                ))}
              </div>
            ) : <p className="k-nota">Sin rutas registradas.</p>}
          </section>
        </div>

        <aside className="k-panel">
          {destacada && tablero
            ? <RutaDestacada ruta={destacada} paradero={tablero.paradero} rutas={rutas} />
            : <p className="k-nota">Cargando rutas…</p>}
        </aside>
      </main>

      <footer className="k-pie">
        {sinRed ? <><Icono nombre="sinWifi" /> Sin conexión — mostrando la última información</> : 'Planifica tu viaje con GoWayki'} · Tiempos estimados según la frecuencia de cada ruta (no es seguimiento GPS) · Datos: Trufi Association / OpenStreetMap
      </footer>
    </div>
  )
}
