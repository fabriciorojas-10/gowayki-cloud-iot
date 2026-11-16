import { soles } from '../utils/espacio'
import Icono from './ui/Icono'

// Tarjeta de un plan. El padre decide qué pasa al elegirlo (callback onElegir).
export default function PlanCard({ plan, elegido, onElegir, textoBoton = 'Elegir plan' }) {
  const destacado = plan.nombre === 'Estándar'
  return (
    <div className={`tarjeta plan ${elegido ? 'plan-elegido' : ''} ${destacado ? 'plan-destacado' : ''}`}>
      {destacado && <span className="badge badge-naranja plan-cinta">Más elegido</span>}
      <h3>{plan.nombre}</h3>
      <div className="plan-precio">{soles(plan.precio)}</div>
      <p className="vacio">{plan.descripcion}</p>
      <ul className="plan-lista">
        <li><b>{plan.dias}</b> días al aire</li>
        <li>Hasta <b>{plan.max_paraderos}</b> paradero{plan.max_paraderos > 1 ? 's' : ''} con pantalla</li>
        <li>Frecuencia <b className="plan-estrellas" aria-label={`${plan.prioridad} de 3`}>{Array.from({ length: plan.prioridad }, (_, i) => <Icono key={i} nombre="estrella" />)}</b></li>
        <li>Código QR con métricas de escaneo</li>
      </ul>
      {onElegir && (
        <button className={`btn btn-bloque ${elegido ? 'btn-oscuro' : 'btn-primario'}`} onClick={() => onElegir(plan)}>
          {elegido ? <><Icono nombre="check" /> Elegido</> : textoBoton}
        </button>
      )}
    </div>
  )
}
