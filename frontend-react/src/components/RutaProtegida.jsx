import { Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { Cargando } from './ui/Estado'

// Solo deja pasar a usuarios con sesión y, si se indica, con uno de los roles permitidos
export default function RutaProtegida({ roles, children }) {
  const { usuario, cargando } = useAuth()
  const ubicacion = useLocation()
  if (cargando) return <Cargando texto="Verificando sesión…" />
  if (!usuario) return <Navigate to="/login" state={{ desde: ubicacion.pathname }} replace />
  if (roles && !roles.includes(usuario.rol)) return <Navigate to="/" replace />
  return children
}
