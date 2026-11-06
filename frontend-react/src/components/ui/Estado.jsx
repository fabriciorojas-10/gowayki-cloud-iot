// Componentes de estado de una petición: cargando, error y vacío
export function Cargando({ texto = 'Cargando…' }) {
  return (
    <div className="estado" role="status">
      <div className="spinner" />
      <span>{texto}</span>
    </div>
  )
}

export function ErrorCaja({ mensaje, onReintentar }) {
  return (
    <div className="alerta alerta-error" role="alert">
      {mensaje}
      {onReintentar && (
        <button className="btn btn-chico btn-secundario" style={{ marginLeft: 12 }} onClick={() => onReintentar()}>
          Reintentar
        </button>
      )}
    </div>
  )
}

export function Vacio({ children }) {
  return <div className="estado vacio">{children}</div>
}

/** Envuelve el contenido según el estado de la petición (props: cargando, error, onReintentar) */
export function SegunEstado({ cargando, error, onReintentar, children }) {
  if (cargando) return <Cargando />
  if (error) return <ErrorCaja mensaje={error} onReintentar={onReintentar} />
  return children
}
