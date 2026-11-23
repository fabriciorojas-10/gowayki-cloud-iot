// Lista de paraderos con pantalla. El estado de la selección vive en el padre (levantado):
import Icono from './ui/Icono'
// recibe `seleccion` y avisa los cambios con `onCambiar`, respetando el máximo del plan.
export default function ParaderoSelector({ paraderos, seleccion, maximo, onCambiar }) {
  const alternar = (id) => {
    if (seleccion.includes(id)) onCambiar(seleccion.filter((x) => x !== id))
    else if (seleccion.length < maximo) onCambiar([...seleccion, id])
  }
  return (
    <div className="paraderos-sel">
      <p className="vacio">Elegidos {seleccion.length} de {maximo}</p>
      <div className="grid grid-2">
        {paraderos.map((p) => {
          const activo = seleccion.includes(p.id)
          const bloqueado = !activo && seleccion.length >= maximo
          return (
            <button type="button" key={p.id} disabled={bloqueado} onClick={() => alternar(p.id)}
              className={`paradero-op ${activo ? 'activo' : ''}`}>
              <span className="paradero-check">{activo && <Icono nombre="check" />}</span>
              <span><b>{p.nombre}</b><small>Administra: {p.responsable_nombre || '—'}</small></span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
