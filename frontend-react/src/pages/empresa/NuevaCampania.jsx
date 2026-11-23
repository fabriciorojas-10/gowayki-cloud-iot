import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, lista, mensajeError } from '../../api/cliente'
import AnuncioForm from '../../components/AnuncioForm'
import CheckoutTarjeta from '../../components/CheckoutTarjeta'
import ParaderoSelector from '../../components/ParaderoSelector'
import PlanCard from '../../components/PlanCard'
import Badge from '../../components/ui/Badge'
import { SegunEstado, Vacio } from '../../components/ui/Estado'
import { useAuth } from '../../context/AuthContext'
import { useApi } from '../../hooks/useApi'
import { soles } from '../../utils/espacio'
import Icono from '../../components/ui/Icono'

const PASOS = ['Anuncio', 'Plan', 'Paraderos', 'Pago', 'Listo']

// Asistente de compra. El estado de todo el proceso vive aquí y se pasa a cada paso por props.
export default function NuevaCampania() {
  const { usuario } = useAuth()
  const [params] = useSearchParams()
  const [paso, setPaso] = useState(0)
  const [anuncio, setAnuncio] = useState(null)
  const [plan, setPlan] = useState(null)
  const [paraderosSel, setParaderosSel] = useState([])
  const [campania, setCampania] = useState(null)
  const [pago, setPago] = useState(null)
  const [error, setError] = useState('')
  const [creando, setCreando] = useState(false)
  const [nuevo, setNuevo] = useState(false)

  const anuncios = useApi('/anuncios/', { transformar: (d) => lista(d).filter((a) => a.estado !== 'rechazado') })
  const planes = useApi('/planes/', {
    transformar: (d) => {
      const ps = lista(d)
      const pre = ps.find((p) => String(p.id) === params.get('plan'))
      if (pre && !plan) setPlan(pre)
      return ps
    },
  })
  const paraderos = useApi('/paraderos/?con_pantalla=true', { transformar: lista })

  const elegirPlan = (p) => {
    setPlan(p)
    setParaderosSel((s) => s.slice(0, p.max_paraderos))
  }

  const crearCampania = async () => {
    setCreando(true)
    setError('')
    try {
      const { data } = await api.post('/campanias/', { anuncio: anuncio.id, plan: plan.id, paraderos: paraderosSel })
      setCampania(data)
      setPaso(3)
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCreando(false)
    }
  }

  const puedeSeguir = [Boolean(anuncio), Boolean(plan), paraderosSel.length > 0][paso]

  return (
    <>
      <div className="titulo-pagina">
        <div><h1>Contratar campaña</h1><p>Cuatro pasos y tu anuncio estará en los paraderos.</p></div>
      </div>

      <ol className="stepper">
        {PASOS.map((p, i) => <li key={p} className={i === paso ? 'actual' : i < paso ? 'hecho' : ''}><span>{i < paso ? <Icono nombre="check" /> : i + 1}</span>{p}</li>)}
      </ol>

      <div className="tarjeta">
        {paso === 0 && (
          <SegunEstado {...anuncios} onReintentar={anuncios.recargar}>
            <div className="tarjeta-cab">
              <h2>¿Qué anuncio quieres mostrar?</h2>
              <button className="btn btn-chico btn-secundario" onClick={() => setNuevo(!nuevo)}>{nuevo ? 'Cancelar' : '+ Subir uno nuevo'}</button>
            </div>
            {nuevo && (
              <div className="tarjeta" style={{ marginBottom: 18, boxShadow: 'none' }}>
                <AnuncioForm onCreado={(a) => { setNuevo(false); anuncios.setDatos([a, ...(anuncios.datos || [])]); setAnuncio(a) }} />
              </div>
            )}
            {anuncios.datos?.length ? (
              <div className="grid anuncios-grid">
                {anuncios.datos.map((a) => (
                  <button key={a.id} type="button" onClick={() => setAnuncio(a)} className={`anuncio-op ${anuncio?.id === a.id ? 'activo' : ''}`}>
                    {a.tipo === 'video' ? <video src={a.url} muted /> : <img src={a.url} alt="" />}
                    <b>{a.titulo}</b>
                    <Badge estado={a.estado} />
                  </button>
                ))}
              </div>
            ) : !nuevo && <Vacio>Primero sube un anuncio.</Vacio>}
          </SegunEstado>
        )}

        {paso === 1 && (
          <SegunEstado {...planes} onReintentar={planes.recargar}>
            <h2>Elige tu plan</h2>
            <div className="grid grid-3">
              {planes.datos?.map((p) => <PlanCard key={p.id} plan={p} elegido={plan?.id === p.id} onElegir={elegirPlan} />)}
            </div>
          </SegunEstado>
        )}

        {paso === 2 && (
          <SegunEstado {...paraderos} onReintentar={paraderos.recargar}>
            <h2>¿En qué paraderos?</h2>
            <ParaderoSelector paraderos={paraderos.datos || []} seleccion={paraderosSel}
              maximo={plan.max_paraderos} onCambiar={setParaderosSel} />
          </SegunEstado>
        )}

        {paso === 3 && campania && (
          <div className="grid grid-2">
            <div>
              <h2>Resumen</h2>
              <table className="tabla">
                <tbody>
                  <tr><td>Anuncio</td><td><b>{anuncio.titulo}</b></td></tr>
                  <tr><td>Plan</td><td>{plan.nombre} · {plan.dias} días</td></tr>
                  <tr><td>Paraderos</td><td>{paraderos.datos.filter((p) => paraderosSel.includes(p.id)).map((p) => p.nombre).join(', ')}</td></tr>
                  <tr><td>Total</td><td><b>{soles(campania.orden.monto)}</b> (IGV incluido)</td></tr>
                </tbody>
              </table>
              <p className="vacio">La campaña empieza cuando GoWayki aprueba el anuncio. Si no lo aprobamos, te devolvemos el dinero.</p>
            </div>
            <CheckoutTarjeta orden={campania.orden} email={usuario.email}
              descripcion={`Plan ${plan.nombre} · ${anuncio.titulo}`} onPagado={(r) => { setPago(r); setPaso(4) }} />
          </div>
        )}

        {paso === 4 && pago && (
          <div className="estado">
            <div className="exito-icono"><Icono nombre="check" /></div>
            <h2>¡Pago aprobado!</h2>
            <p>{pago.tarjeta} · {soles(pago.monto)} · Boleta {pago.comprobante}</p>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
              {pago.boletaUrl && <a className="btn btn-secundario" href={pago.boletaUrl} target="_blank" rel="noreferrer"><Icono nombre="boleta" /> Descargar boleta</a>}
              <Link className="btn btn-primario" to="/empresa">Ir a mi panel</Link>
            </div>
          </div>
        )}

        {error && <div className="alerta alerta-error" style={{ marginTop: 14 }}>{error}</div>}

        {paso < 3 && (
          <div className="stepper-acciones">
            <button className="btn btn-fantasma" disabled={paso === 0} onClick={() => setPaso(paso - 1)}>← Atrás</button>
            {paso < 2 && <button className="btn btn-primario" disabled={!puedeSeguir} onClick={() => setPaso(paso + 1)}>Siguiente →</button>}
            {paso === 2 && (
              <button className="btn btn-primario" disabled={!puedeSeguir || creando} onClick={crearCampania}>
                {creando ? 'Creando orden…' : `Ir a pagar ${soles(plan.precio)}`}
              </button>
            )}
          </div>
        )}
      </div>
    </>
  )
}
