import { Link } from 'react-router-dom'
import { lista } from '../api/cliente'
import PlanCard from '../components/PlanCard'
import { SegunEstado } from '../components/ui/Estado'
import { useApi } from '../hooks/useApi'
import Icono from '../components/ui/Icono'

const PASOS = [
  ['1', 'Crea tu cuenta', 'Registra tu empresa con su RUC en un minuto.'],
  ['2', 'Sube tu anuncio', 'Imagen o video vertical con un enlace para el código QR.'],
  ['3', 'Elige plan y paraderos', 'Paga con tarjeta; GoWayki revisa y publica tu anuncio.'],
  ['4', 'Mide resultados', 'Impresiones en pantalla y escaneos del QR por paradero.'],
]

export default function Inicio() {
  const paraderos = useApi('/paraderos/?con_pantalla=true', { transformar: lista })
  const planes = useApi('/planes/', { transformar: lista })

  return (
    <>
      <section className="hero">
        <div>
          <span className="badge badge-naranja">Arequipa · pantallas en paraderos</span>
          <h1>Tu marca donde Arequipa espera su micro</h1>
          <p>
            Paradero Digital GoWayki muestra rutas, tiempos y publicidad en pantallas conectadas
            a una Raspberry Pi. Las empresas contratan espacios y miden cada escaneo de su QR.
          </p>
          <div className="hero-acciones">
            <Link to="/registro" className="btn btn-primario">Anunciar mi empresa</Link>
            <Link to="/planes" className="btn btn-secundario">Ver planes</Link>
          </div>
        </div>
        <div className="hero-pantalla" aria-hidden="true">
          <div className="hero-pantalla-cab"><img src="/gowayki-logo-oscuro.png" alt="" />Av. Ejército</div>
          <div className="hero-pantalla-ruta"><b style={{ background: '#FF6B00' }}>2A</b> Cono Norte – Centro</div>
          <div className="hero-pantalla-ruta"><b style={{ background: '#475569' }}>7</b> Cayma – Paucarpata</div>
          <div className="hero-pantalla-anuncio">TU ANUNCIO AQUÍ<small>Escanea el QR</small></div>
        </div>
      </section>

      <h2 className="seccion-titulo">¿Cómo funciona?</h2>
      <div className="grid grid-4">
        {PASOS.map(([n, t, d]) => (
          <div key={n} className="tarjeta paso">
            <span className="paso-num">{n}</span>
            <h3>{t}</h3>
            <p className="vacio">{d}</p>
          </div>
        ))}
      </div>

      <h2 className="seccion-titulo">Paraderos con pantalla</h2>
      <SegunEstado cargando={paraderos.cargando} error={paraderos.error} onReintentar={paraderos.recargar}>
        <div className="grid grid-3">
          {paraderos.datos?.map((p) => (
            <div key={p.id} className="tarjeta">
              <h3><Icono nombre="pin" className="icono-acento" /> {p.nombre}</h3>
              <p className="vacio">Arequipa · {p.lat.toFixed(4)}, {p.lon.toFixed(4)}</p>
              <div className="tarjeta-cab" style={{ margin: 0 }}>
                <span className="badge">Administra: {p.responsable_nombre || '—'}</span>
                <Link to={`/paradero/${p.id}`} className="btn btn-chico btn-secundario">Ver pantalla</Link>
              </div>
            </div>
          ))}
        </div>
      </SegunEstado>

      <h2 className="seccion-titulo">Planes</h2>
      <SegunEstado cargando={planes.cargando} error={planes.error} onReintentar={planes.recargar}>
        <div className="grid grid-3">
          {planes.datos?.map((p) => <PlanCard key={p.id} plan={p} />)}
        </div>
      </SegunEstado>
    </>
  )
}
