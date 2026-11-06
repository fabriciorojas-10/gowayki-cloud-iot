import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { mensajeError } from '../api/cliente'
import Campo from '../components/ui/Campo'
import { useAuth } from '../context/AuthContext'

// A dónde va cada rol después de ingresar
export const inicioDelRol = (u) =>
  u.rol === 'admin' ? '/admin-panel' : u.rol === 'empresa' ? '/empresa' : `/espacio/${u.subdominio}`

export default function Login() {
  const { usuario, login } = useAuth()
  const [datos, setDatos] = useState({ username: '', password: '' })
  const [estado, setEstado] = useState({ enviando: false, error: '' })
  const navegar = useNavigate()
  const desde = useLocation().state?.desde

  if (usuario) return <Navigate to={desde || inicioDelRol(usuario)} replace />

  const enviar = async (e) => {
    e.preventDefault()
    setEstado({ enviando: true, error: '' })
    try {
      const u = await login(datos.username.trim(), datos.password)
      navegar(desde || inicioDelRol(u), { replace: true })
    } catch (err) {
      const msg = err.response?.status === 401 ? 'Usuario o contraseña incorrectos.' : mensajeError(err)
      setEstado({ enviando: false, error: msg })
    }
  }

  return (
    <div className="caja-auth tarjeta">
      <h1>Ingresar</h1>
      <p className="vacio">Empresas, integrantes y administradores de GoWayki.</p>
      <form onSubmit={enviar}>
        <Campo etiqueta="Usuario" name="username" autoComplete="username" value={datos.username}
          onChange={(e) => setDatos({ ...datos, username: e.target.value })} required />
        <Campo etiqueta="Contraseña" name="password" type="password" autoComplete="current-password" value={datos.password}
          onChange={(e) => setDatos({ ...datos, password: e.target.value })} required />
        {estado.error && <div className="alerta alerta-error" style={{ marginBottom: 14 }}>{estado.error}</div>}
        <button className="btn btn-primario btn-bloque" disabled={estado.enviando}>
          {estado.enviando ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
      <p className="vacio" style={{ textAlign: 'center' }}>¿Tu empresa aún no tiene cuenta? <Link to="/registro">Regístrala</Link></p>
    </div>
  )
}
