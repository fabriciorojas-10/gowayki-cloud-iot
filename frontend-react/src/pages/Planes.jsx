import { useNavigate } from 'react-router-dom'
import { lista } from '../api/cliente'
import PlanCard from '../components/PlanCard'
import { SegunEstado } from '../components/ui/Estado'
import { useAuth } from '../context/AuthContext'
import { useApi } from '../hooks/useApi'

export default function Planes() {
  const { datos: planes, cargando, error, recargar } = useApi('/planes/', { transformar: lista })
  const { usuario } = useAuth()
  const navegar = useNavigate()
  const elegir = (plan) => navegar(usuario?.rol === 'empresa' ? `/empresa/campania?plan=${plan.id}` : '/registro')

  return (
    <>
      <div className="titulo-pagina">
        <div>
          <h1>Planes de publicidad</h1>
          <p>Tu anuncio en las pantallas de los paraderos de Arequipa, con QR medible.</p>
        </div>
      </div>
      <SegunEstado cargando={cargando} error={error} onReintentar={recargar}>
        <div className="grid grid-3">
          {planes?.map((p) => <PlanCard key={p.id} plan={p} onElegir={elegir} textoBoton="Contratar" />)}
        </div>
      </SegunEstado>
    </>
  )
}
