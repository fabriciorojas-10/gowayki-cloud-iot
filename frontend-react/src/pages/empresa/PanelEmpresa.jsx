import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, lista, mensajeError } from '../../api/cliente'
import { urlBoletaOrden } from '../../api/pagos'
import AnuncioForm from '../../components/AnuncioForm'
import CheckoutTarjeta from '../../components/CheckoutTarjeta'
import Badge from '../../components/ui/Badge'
import { SegunEstado, Vacio } from '../../components/ui/Estado'
import Modal from '../../components/ui/Modal'
import { useAuth } from '../../context/AuthContext'
import { useApi } from '../../hooks/useApi'
import { fecha, soles } from '../../utils/espacio'
import GraficoBarras from '../../components/ui/GraficoBarras'
import Icono from '../../components/ui/Icono'

const PESTANIAS = [['anuncios', 'Mis anuncios'], ['campanias', 'Campañas'], ['ordenes', 'Órdenes y boletas']]

// Impresiones por día de las últimas 2 semanas, con los días sin datos en cero
function ultimosDias(porDia, dias = 14) {
  const totales = {}
  for (const f of porDia) if (f.tipo === 'impresion') totales[f.dia] = (totales[f.dia] || 0) + f.total
  return Array.from({ length: dias }, (_, i) => {
    // Fecha de Lima (UTC-5 todo el año) en formato AAAA-MM-DD, igual que la que entrega el backend
    const clave = new Date(Date.now() - 5 * 3600000 - (dias - 1 - i) * 86400000).toISOString().slice(0, 10)
    return { etiqueta: clave.slice(8), valor: totales[clave] || 0, detalle: `${clave.slice(8)}/${clave.slice(5, 7)}` }
  })
}

function Metricas({ anuncio }) {
  const { datos, cargando, error } = useApi(`/anuncios/${anuncio.id}/metricas/`)
  return (
    <SegunEstado cargando={cargando} error={error}>
      {datos && (datos.por_paradero.length ? (
        <>
        <p className="sub" style={{ marginTop: 0 }}>Impresiones · últimos 14 días</p>
        <GraficoBarras alto={110} datos={ultimosDias(datos.por_dia)} />
        <table className="tabla" style={{ marginTop: 14 }}>
          <thead><tr><th>Paradero</th><th>Tipo</th><th>Total</th></tr></thead>
          <tbody>
            {datos.por_paradero.map((f, i) => (
              <tr key={i}><td>{f.paradero__nombre || '—'}</td><td>{f.tipo === 'clic' ? 'Escaneos QR' : 'Impresiones'}</td><td><b>{f.total}</b></td></tr>
            ))}
          </tbody>
        </table>
        </>
      ) : <Vacio>Todavía no hay impresiones ni escaneos.</Vacio>)}
    </SegunEstado>
  )
}

export default function PanelEmpresa() {
  const { usuario } = useAuth()
  const [pestania, setPestania] = useState('anuncios')
  const [modal, setModal] = useState(null) // {tipo: 'nuevo' | 'metricas' | 'pagar', item}
  const [aviso, setAviso] = useState('')
  const anuncios = useApi('/anuncios/', { transformar: lista })
  const campanias = useApi('/campanias/', { transformar: lista })
  const ordenes = useApi('/ordenes/', { transformar: lista })

  const total = (campo) => (anuncios.datos || []).reduce((s, a) => s + (a[campo] || 0), 0)
  const activas = (campanias.datos || []).filter((c) => c.estado === 'activa').length

  const eliminarCampania = async (c) => {
    if (!window.confirm(`¿Eliminar la campaña de "${c.anuncio_titulo}"? Aún no está pagada.`)) return
    try {
      await api.delete(`/campanias/${c.id}/`)
      campanias.recargar(true)
      ordenes.recargar(true)
    } catch (e) { setAviso(mensajeError(e)) }
  }

  const alPagar = () => {
    setModal(null)
    setAviso('¡Pago aprobado! Tu campaña pasará a revisión y se activará cuando GoWayki apruebe el anuncio.')
    campanias.recargar(true)
    ordenes.recargar(true)
  }

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>{usuario.empresa?.razon_social || 'Mi empresa'}</h1>
          <p>RUC {usuario.empresa?.ruc} · {usuario.email}</p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn btn-secundario" onClick={() => setModal({ tipo: 'nuevo' })}>+ Nuevo anuncio</button>
          <Link to="/empresa/campania" className="btn btn-primario">Contratar campaña</Link>
        </div>
      </div>

      <div className="grid grid-4" style={{ marginBottom: 22 }}>
        <div className="tarjeta kpi"><b>{anuncios.datos?.length ?? '—'}</b><span>Anuncios</span></div>
        <div className="tarjeta kpi"><b>{activas}</b><span>Campañas activas</span></div>
        <div className="tarjeta kpi"><b>{total('impresiones')}</b><span>Impresiones en pantalla</span></div>
        <div className="tarjeta kpi"><b>{total('clics')}</b><span>Escaneos del QR</span></div>
      </div>

      {aviso && <div className="alerta alerta-ok" style={{ marginBottom: 16 }} onClick={() => setAviso('')}>{aviso}</div>}

      <div className="pestanias">
        {PESTANIAS.map(([k, t]) => (
          <button key={k} className={pestania === k ? 'activa' : ''} onClick={() => setPestania(k)}>{t}</button>
        ))}
      </div>

      <div className="tarjeta">
        {pestania === 'anuncios' && (
          <SegunEstado {...anuncios} onReintentar={anuncios.recargar}>
            {anuncios.datos?.length ? (
              <div className="tabla-scroll"><table className="tabla">
                <thead><tr><th></th><th>Anuncio</th><th>Estado</th><th>Impresiones</th><th>QR</th><th></th></tr></thead>
                <tbody>
                  {anuncios.datos.map((a) => (
                    <tr key={a.id}>
                      <td>{a.tipo === 'video' ? <video className="miniatura" src={a.url} muted /> : <img className="miniatura" src={a.url} alt="" />}</td>
                      <td><b>{a.titulo}</b><br /><small className="vacio">{a.enlace || 'Sin enlace'}</small>
                        {a.motivo_rechazo && <div className="alerta alerta-error" style={{ marginTop: 6, padding: '6px 10px' }}>{a.motivo_rechazo}</div>}</td>
                      <td><Badge estado={a.estado} /></td>
                      <td>{a.impresiones}</td>
                      <td>{a.clics}</td>
                      <td><button className="btn btn-chico btn-secundario" onClick={() => setModal({ tipo: 'metricas', item: a })}>Métricas</button></td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : <Vacio>Aún no tienes anuncios. <button className="btn btn-chico btn-primario" onClick={() => setModal({ tipo: 'nuevo' })}>Crear el primero</button></Vacio>}
          </SegunEstado>
        )}

        {pestania === 'campanias' && (
          <SegunEstado {...campanias} onReintentar={campanias.recargar}>
            {campanias.datos?.length ? (
              <div className="tabla-scroll"><table className="tabla">
                <thead><tr><th>Anuncio</th><th>Plan</th><th>Paraderos</th><th>Vigencia</th><th>Estado</th><th></th></tr></thead>
                <tbody>
                  {campanias.datos.map((c) => (
                    <tr key={c.id}>
                      <td><b>{c.anuncio_titulo}</b></td>
                      <td>{c.plan_nombre}</td>
                      <td>{c.paraderos.length}</td>
                      <td>{c.inicio ? `${fecha(c.inicio)} → ${fecha(c.fin)}` : '—'}</td>
                      <td><Badge estado={c.estado} /></td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {c.estado === 'pendiente_pago' && c.orden && (
                          <>
                            <button className="btn btn-chico btn-primario" onClick={() => setModal({ tipo: 'pagar', item: c })}>Pagar {soles(c.orden.monto)}</button>{' '}
                            <button className="btn btn-chico btn-peligro" onClick={() => eliminarCampania(c)}>Eliminar</button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : <Vacio>Sin campañas. <Link to="/empresa/campania">Contrata tu primera campaña</Link>.</Vacio>}
          </SegunEstado>
        )}

        {pestania === 'ordenes' && (
          <SegunEstado {...ordenes} onReintentar={ordenes.recargar}>
            {ordenes.datos?.length ? (
              <div className="tabla-scroll"><table className="tabla">
                <thead><tr><th>Fecha</th><th>Detalle</th><th>Monto</th><th>Estado</th><th>Comprobante</th></tr></thead>
                <tbody>
                  {ordenes.datos.map((o) => (
                    <tr key={o.codigo}>
                      <td>{fecha(o.pagada_en || o.creada)}</td>
                      <td><b>{o.plan}</b> · {o.anuncio}<br /><small className="vacio">{o.codigo.slice(0, 8)}</small></td>
                      <td>{soles(o.monto)}</td>
                      <td><Badge estado={o.estado} />{o.detalle_error && <><br /><small className="error-campo">{o.detalle_error}</small></>}</td>
                      <td>{o.estado === 'pagada' && o.comprobante
                        ? <a className="btn btn-chico btn-secundario" href={urlBoletaOrden(o.codigo)} target="_blank" rel="noreferrer"><Icono nombre="boleta" /> {o.comprobante}</a>
                        : o.referencia_pago === 'demo' ? <small className="vacio">Pago de demostración</small> : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table></div>
            ) : <Vacio>Todavía no tienes órdenes.</Vacio>}
          </SegunEstado>
        )}
      </div>

      {modal?.tipo === 'nuevo' && (
        <Modal titulo="Nuevo anuncio" onCerrar={() => setModal(null)}>
          <AnuncioForm onCreado={() => {
            setModal(null)
            setAviso('Anuncio enviado. GoWayki lo revisará antes de publicarlo.')
            anuncios.recargar(true)
          }} />
        </Modal>
      )}
      {modal?.tipo === 'metricas' && (
        <Modal titulo={`Métricas · ${modal.item.titulo}`} onCerrar={() => setModal(null)}>
          <Metricas anuncio={modal.item} />
        </Modal>
      )}
      {modal?.tipo === 'pagar' && (
        <Modal titulo="Pagar campaña" onCerrar={() => setModal(null)}>
          <CheckoutTarjeta orden={modal.item.orden} email={usuario.email}
            descripcion={`Plan ${modal.item.plan_nombre} · ${modal.item.anuncio_titulo}`} onPagado={alPagar} />
        </Modal>
      )}
    </>
  )
}
