import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { api, lista, mensajeError } from '../../api/cliente'
import AnuncioForm from '../../components/AnuncioForm'
import PantallaPreview from '../../components/PantallaPreview'
import Badge from '../../components/ui/Badge'
import { SegunEstado, Vacio } from '../../components/ui/Estado'
import Modal from '../../components/ui/Modal'
import { useAuth } from '../../context/AuthContext'
import { useApi } from '../../hooks/useApi'
import Micro from '../../components/rutas/Micro'
import { acentoRuta, bordeRuta, colorRuta, rutaCorta, textoSobre } from '../../utils/espacio'
import Icono from '../../components/ui/Icono'

// Vista previa en vivo de un paradero del integrante
function ParaderoEnVivo({ paradero }) {
  const pl = useApi(`/paraderos/${paradero.id}/playlist/`, { intervalo: 30000 })
  const rutas = useApi(`/paraderos/${paradero.id}/rutas/`)
  return (
    <div className="tarjeta">
      <div className="tarjeta-cab">
        <h2 style={{ margin: 0 }}><Icono nombre="pin" className="icono-acento" /> {paradero.nombre}</h2>
        <a className="btn btn-chico btn-secundario" href={`/paradero/${paradero.id}`} target="_blank" rel="noreferrer">Pantalla completa <Icono nombre="externo" /></a>
      </div>
      <div className="espacio-paradero">
        <SegunEstado {...pl}><PantallaPreview anuncios={pl.datos?.anuncios} /></SegunEstado>
        <div>
          <h3 className="sub">Rutas que pasan</h3>
          <SegunEstado {...rutas}>
            {rutas.datos?.length ? (
              <div className="rutas-lista">
                {rutas.datos.slice(0, 12).map((r) => (
                  <span key={r.id} className="ruta-chip" title={r.nombre}
                    style={{ '--c': colorRuta(r), '--t': textoSobre(colorRuta(r)), '--b': bordeRuta(r), '--a': acentoRuta(r) }}>
                    <Micro ruta={r} className="ruta-chip-micro" />
                    <b>{rutaCorta(r)}</b>
                    <span>→ {r.destino || r.nombre}<small>{r.corredor?.etiqueta} {r.corredor?.empresa}</small></span>
                  </span>
                ))}
              </div>
            ) : <Vacio>Sin rutas registradas.</Vacio>}
          </SegunEstado>
          <h3 className="sub">En rotación</h3>
          <p className="vacio">{pl.datos?.anuncios?.length || 0} anuncios · {pl.datos?.anuncios?.filter((a) => a.patrocinado).length || 0} patrocinados</p>
        </div>
      </div>
    </div>
  )
}

export default function Espacio({ subdominio: delHost }) {
  const params = useParams()
  const sub = delHost || params.subdominio
  const { usuario } = useAuth()
  const espacio = useApi(`/espacios/${sub}/`)
  const esDuenio = usuario?.rol === 'integrante' && usuario.subdominio === sub
  const misAnuncios = useApi(esDuenio ? '/anuncios/' : null, { transformar: lista })
  const [creando, setCreando] = useState(false)
  const [error, setError] = useState('')

  const borrar = async (a) => {
    if (!window.confirm(`¿Eliminar "${a.titulo}"?`)) return
    try {
      await api.delete(`/anuncios/${a.id}/`)
      misAnuncios.setDatos(misAnuncios.datos.filter((x) => x.id !== a.id))
    } catch (e) { setError(mensajeError(e)) }
  }

  return (
    <SegunEstado {...espacio} onReintentar={espacio.recargar}>
      {espacio.datos && (
        <>
          <div className="titulo-pagina">
            <div>
              <span className="badge badge-naranja">{sub}.paradero</span>
              <h1>Espacio de {espacio.datos.nombre}</h1>
              <p>Paraderos que administra y los anuncios que se muestran en sus pantallas.</p>
            </div>
            {esDuenio && <button className="btn btn-primario" onClick={() => setCreando(true)}>+ Nuevo anuncio</button>}
          </div>

          <div className="grid" style={{ marginBottom: 22 }}>
            {espacio.datos.paraderos.length
              ? espacio.datos.paraderos.map((p) => <ParaderoEnVivo key={p.id} paradero={p} />)
              : <Vacio>Este integrante todavía no tiene paraderos asignados.</Vacio>}
          </div>

          {esDuenio && (
            <div className="tarjeta">
              <h2>Mis anuncios</h2>
              <p className="vacio">Tus anuncios se publican al instante en tus paraderos (sin revisión) y se intercalan con los patrocinados.</p>
              {error && <div className="alerta alerta-error">{error}</div>}
              <SegunEstado {...misAnuncios} onReintentar={misAnuncios.recargar}>
                {misAnuncios.datos?.length ? (
                  <div className="tabla-scroll"><table className="tabla">
                    <thead><tr><th></th><th>Anuncio</th><th>Estado</th><th>Impresiones</th><th>QR</th><th></th></tr></thead>
                    <tbody>
                      {misAnuncios.datos.map((a) => (
                        <tr key={a.id}>
                          <td><img className="miniatura" src={a.url} alt="" /></td>
                          <td><b>{a.titulo}</b><br /><small className="vacio">{a.enlace}</small></td>
                          <td><Badge estado={a.estado} /></td>
                          <td>{a.impresiones}</td><td>{a.clics}</td>
                          <td><button className="btn btn-chico btn-peligro" onClick={() => borrar(a)}>Eliminar</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table></div>
                ) : <Vacio>Aún no subes anuncios propios.</Vacio>}
              </SegunEstado>
            </div>
          )}

          {creando && (
            <Modal titulo="Nuevo anuncio para mis paraderos" onCerrar={() => setCreando(false)}>
              <AnuncioForm paraderos={espacio.datos.paraderos}
                onCreado={(a) => { setCreando(false); misAnuncios.setDatos([a, ...(misAnuncios.datos || [])]) }} />
            </Modal>
          )}
        </>
      )}
    </SegunEstado>
  )
}
