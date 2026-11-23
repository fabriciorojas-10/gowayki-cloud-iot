import Icono from './Icono'

// Componentes de estado de una petición: cargando, error y vacío
export function Cargando({ texto = 'Cargando…' }) {
  // Siluetas con brillo en vez de un círculo girando: la página no "salta" al llegar los datos
  return (
    <div className="esqueleto" role="status" aria-label={texto}>
      <i /><i /><i /><i />
    </div>
  )
}

export function ErrorCaja({ mensaje, onReintentar }) {
  return (
    <div className="alerta alerta-error" role="alert">
      <Icono nombre="alerta" /> {mensaje}
      {onReintentar && (
        <button className="btn btn-chico btn-secundario" style={{ marginLeft: 12 }} onClick={() => onReintentar()}>
          Reintentar
        </button>
      )}
    </div>
  )
}

export function Vacio({ children, icono = 'vacio' }) {
  return (
    <div className="estado vacio">
      <span className="vacio-icono"><Icono nombre={icono} /></span>
      <div>{children}</div>
    </div>
  )
}

/** Envuelve el contenido según el estado de la petición (props: cargando, error, onReintentar) */
export function SegunEstado({ cargando, error, onReintentar, children }) {
  if (cargando) return <Cargando />
  if (error) return <ErrorCaja mensaje={error} onReintentar={onReintentar} />
  return children
}
