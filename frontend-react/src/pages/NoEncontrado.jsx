import { Link } from 'react-router-dom'

export default function NoEncontrado() {
  return (
    <div className="estado">
      <h1 style={{ fontSize: '3rem', color: 'var(--gw-naranja)' }}>404</h1>
      <p>Esta parada no existe en nuestra ruta.</p>
      <Link to="/" className="btn btn-primario">Volver al inicio</Link>
    </div>
  )
}
