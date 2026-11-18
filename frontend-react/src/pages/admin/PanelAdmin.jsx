import { useState } from 'react'
import { api, lista, mensajeError } from '../../api/cliente'
import { urlBoletaOrden } from '../../api/pagos'
import Badge from '../../components/ui/Badge'
import { SegunEstado, Vacio } from '../../components/ui/Estado'
import Modal from '../../components/ui/Modal'
import { useApi } from '../../hooks/useApi'
import { fecha, soles } from '../../utils/espacio'
import GraficoBarras from '../../components/ui/GraficoBarras'
import Icono from '../../components/ui/Icono'

// '2026-11' -> 'nov 26'
const nombreMes = (m) => new Date(`${m}-15T12:00:00`).toLocaleDateString('es-PE', { month: 'short', year: '2-digit' }).replace('.', '')

const PESTANIAS = [['resumen', 'Resumen'], ['aprobaciones', 'Aprobaciones'], ['ordenes', 'Órdenes'], ['dispositivos', 'Pantallas']]

function Resumen() {
  const { datos: r, cargando, error, recargar } = useApi('/ventas/resumen/')
  const maximo = Math.max(1, ...(r?.por_plan || []).map((p) => Number(p.total)))
  return (
    <SegunEstado cargando={cargando} error={error} onReintentar={recargar}>
      {r && (
        <>
          <div className="grid grid-4" style={{ marginBottom: 18 }}>
            <div className="tarjeta kpi"><b>{soles(r.ingresos_total)}</b><span>Ingresos cobrados</span></div>
            <div className="tarjeta kpi"><b>{r.campanias_activas}</b><span>Campañas activas</span></div>
            <div className="tarjeta kpi"><b>{r.anuncios_pendientes}</b><span>Anuncios por revisar</span></div>
            <div className="tarjeta kpi"><b>{r.ordenes_por_estado.pagada || 0}</b><span>Órdenes pagadas</span></div>
          </div>
          <div className="tarjeta">
            <h2>Ingresos por plan</h2>
            {r.por_plan.length ? r.por_plan.map((p) => (
              <div key={p.plan} className="barra-fila">
                <span>{p.plan}</span>
                <div className="barra"><div style={{ width: `${(Number(p.total) / maximo) * 100}%` }} /></div>
                <b>{soles(p.total)}</b><small className="vacio">{p.ordenes} orden{p.ordenes > 1 ? 'es' : ''}</small>
              </div>
            )) : <Vacio>Aún no hay ventas.</Vacio>}
          </div>
          {r.por_mes.length > 0 && (
            <div className="tarjeta" style={{ marginTop: 18 }}>
              <div className="tarjeta-cab"><h2>Ingresos por mes</h2><span className="badge badge-naranja">Órdenes pagadas</span></div>
              <GraficoBarras formato={soles} datos={r.por_mes.slice(-12).map((m) => ({
                etiqueta: nombreMes(m.mes), valor: m.total, detalle: `${nombreMes(m.mes)} · ${m.ordenes} orden${m.ordenes > 1 ? 'es' : ''}` }))} />
            </div>
          )}
        </>
      )}
    </SegunEstado>
  )
}

function Aprobaciones() {
  const pendientes = useApi('/anuncios/?estado=pendiente', { transformar: lista })
  const [rechazando, setRechazando] = useState(null)
  const [motivo, setMotivo] = useState('')
  const [error, setError] = useState('')

  const actuar = async (a, accion, cuerpo) => {
    setError('')
    try {
      await api.post(`/anuncios/${a.id}/${accion}/`, cuerpo)
      pendientes.setDatos(pendientes.datos.filter((x) => x.id !== a.id))
      setRechazando(null)
      setMotivo('')
    } catch (e) { setError(mensajeError(e)) }
  }

  return (
    <SegunEstado {...pendientes} onReintentar={pendientes.recargar}>
      {error && <div className="alerta alerta-error" style={{ marginBottom: 12 }}>{error}</div>}
      {pendientes.datos?.length ? (
        <div className="grid grid-3">
          {pendientes.datos.map((a) => (
            <div key={a.id} className="tarjeta revision">
              <div className="pantalla-mini">
                {a.tipo === 'video' ? <video src={a.url} muted autoPlay loop playsInline /> : <img src={a.url} alt={a.titulo} />}
              </div>
              <h3>{a.titulo}</h3>
              <p className="vacio">{a.propietario_nombre} · {a.duracion_seg}s<br />{a.enlace && <a href={a.enlace} target="_blank" rel="noreferrer">{a.enlace}</a>}</p>
              <div style={{ display: 'flex', gap: 8 }}>
                <button className="btn btn-chico btn-primario" onClick={() => actuar(a, 'aprobar')}>Aprobar</button>
                <button className="btn btn-chico btn-peligro" onClick={() => setRechazando(a)}>Rechazar</button>
              </div>
            </div>
          ))}
        </div>
      ) : <Vacio icono="listo">No hay anuncios pendientes de revisión.</Vacio>}
      {rechazando && (
        <Modal titulo={`Rechazar "${rechazando.titulo}"`} onCerrar={() => setRechazando(null)}>
          <div className="campo">
            <label htmlFor="motivo">Motivo (la empresa lo verá)</label>
            <textarea id="motivo" rows={3} value={motivo} onChange={(e) => setMotivo(e.target.value)} />
          </div>
          <button className="btn btn-peligro btn-bloque" disabled={!motivo.trim()} onClick={() => actuar(rechazando, 'rechazar', { motivo })}>Rechazar anuncio</button>
        </Modal>
      )}
    </SegunEstado>
  )
}

function Ordenes() {
  const [filtro, setFiltro] = useState('')
  const ordenes = useApi(`/ordenes/${filtro ? `?estado=${filtro}` : ''}`, { transformar: lista })
  return (
    <>
      <div className="filtros">
        {[['', 'Todas'], ['pagada', 'Pagadas'], ['pendiente', 'Pendientes'], ['fallida', 'Rechazadas']].map(([v, t]) => (
          <button key={v} className={`btn btn-chico ${filtro === v ? 'btn-oscuro' : 'btn-secundario'}`} onClick={() => setFiltro(v)}>{t}</button>
        ))}
      </div>
      <SegunEstado {...ordenes} onReintentar={ordenes.recargar}>
        {ordenes.datos?.length ? (
          <div className="tabla-scroll"><table className="tabla">
            <thead><tr><th>Fecha</th><th>Empresa</th><th>Plan / anuncio</th><th>Monto</th><th>Estado</th><th>Referencia</th><th></th></tr></thead>
            <tbody>
              {ordenes.datos.map((o) => (
                <tr key={o.codigo}>
                  <td>{fecha(o.pagada_en || o.creada)}</td>
                  <td><b>{o.empresa_nombre}</b></td>
                  <td>{o.plan} · {o.anuncio}</td>
                  <td>{soles(o.monto)}</td>
                  <td><Badge estado={o.estado} /></td>
                  <td><small>{o.referencia_pago || '—'}</small></td>
                  <td>{o.estado === 'pagada' && o.comprobante && <a className="btn btn-chico btn-secundario" href={urlBoletaOrden(o.codigo)} target="_blank" rel="noreferrer"><Icono nombre="boleta" /> {o.comprobante}</a>}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        ) : <Vacio>No hay órdenes con ese filtro.</Vacio>}
      </SegunEstado>
    </>
  )
}

function Dispositivos() {
  const disp = useApi('/dispositivos/', { transformar: lista, intervalo: 10000 })
  return (
    <SegunEstado {...disp} onReintentar={disp.recargar}>
      {disp.datos?.length ? (
        <div className="grid grid-3">
          {disp.datos.map((d) => (
            <div key={d.id} className="tarjeta">
              <div className="tarjeta-cab" style={{ marginBottom: 6 }}>
                <h3 style={{ margin: 0 }}><Icono nombre={d.tipo === 'raspberry' ? 'placa' : 'pantalla'} className="icono-acento" /> {d.nombre}</h3>
                <Badge color={d.en_linea ? 'verde' : 'rojo'}>{d.en_linea ? 'En línea' : 'Sin conexión'}</Badge>
              </div>
              <p className="vacio"><Icono nombre="pin" /> {d.paradero_nombre || 'Sin paradero'}<br />
                Último latido: {d.ultimo_latido ? new Date(d.ultimo_latido).toLocaleString('es-PE') : 'nunca'}
                {d.temperatura_cpu != null && <> · CPU {d.temperatura_cpu} °C</>}
                {d.pines?.length > 0 && <> · {d.pines.length} pines</>}</p>
              {d.paradero && <a className="btn btn-chico btn-secundario" href={`/paradero/${d.paradero}`} target="_blank" rel="noreferrer">Ver pantalla</a>}
            </div>
          ))}
        </div>
      ) : <Vacio>No hay pantallas registradas.</Vacio>}
      <p className="vacio" style={{ marginTop: 14 }}>
        Pines GPIO y vinculación: Panel IoT (pestaña Raspberry Pi) o{' '}
        <a href="/iot/admin" target="_blank" rel="noreferrer">/iot/admin</a> (kiosco FastAPI).
      </p>
    </SegunEstado>
  )
}

export default function PanelAdmin() {
  const [pestania, setPestania] = useState('resumen')
  return (
    <>
      <div className="titulo-pagina">
        <div><h1>Panel GoWayki</h1><p>Ventas, revisión de anuncios y estado de las pantallas.</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <a className="btn btn-secundario" href="/iot/admin" target="_blank" rel="noreferrer">Panel IoT kiosco <Icono nombre="externo" /></a>
          <a className="btn btn-secundario" href="/admin/" target="_blank" rel="noreferrer">Admin de Django <Icono nombre="externo" /></a>
        </div>
      </div>
      <div className="pestanias">
        {PESTANIAS.map(([k, t]) => <button key={k} className={pestania === k ? 'activa' : ''} onClick={() => setPestania(k)}>{t}</button>)}
      </div>
      {pestania === 'resumen' && <Resumen />}
      {pestania === 'aprobaciones' && <div className="tarjeta"><Aprobaciones /></div>}
      {pestania === 'ordenes' && <div className="tarjeta"><Ordenes /></div>}
      {pestania === 'dispositivos' && <Dispositivos />}
    </>
  )
}
