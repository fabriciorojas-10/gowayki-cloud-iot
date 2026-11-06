// Campo de formulario controlado: el padre guarda el valor y recibe los cambios por onChange (callback)
export default function Campo({ etiqueta, ayuda, error, como = 'input', children, ...props }) {
  const Control = como
  return (
    <div className="campo">
      <label htmlFor={props.id || props.name}>{etiqueta}</label>
      {como === 'select' ? <select id={props.id || props.name} {...props}>{children}</select>
        : <Control id={props.id || props.name} {...props} />}
      {error ? <small className="error-campo">{error}</small> : ayuda && <small>{ayuda}</small>}
    </div>
  )
}
