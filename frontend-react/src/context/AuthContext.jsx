import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { api, tokens } from '../api/cliente'

// Estado de la sesión compartido por toda la app (levantamiento de estado con Context)
const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [usuario, setUsuario] = useState(null)
  const [cargando, setCargando] = useState(Boolean(tokens.acceso()))

  const cargarUsuario = useCallback(async () => {
    if (!tokens.acceso()) { setUsuario(null); setCargando(false); return null }
    try {
      const { data } = await api.get('/auth/yo/')
      setUsuario(data)
      return data
    } catch {
      tokens.limpiar()
      setUsuario(null)
      return null
    } finally {
      setCargando(false)
    }
  }, [])

  useEffect(() => {
    cargarUsuario()
    const alExpirar = () => setUsuario(null)
    window.addEventListener('gw:sesion-expirada', alExpirar)
    return () => window.removeEventListener('gw:sesion-expirada', alExpirar)
  }, [cargarUsuario])

  const login = async (username, password) => {
    const { data } = await api.post('/auth/token/', { username, password })
    tokens.guardar(data)
    return cargarUsuario()
  }

  const logout = () => {
    tokens.limpiar()
    setUsuario(null)
  }

  return (
    <AuthContext.Provider value={{ usuario, cargando, login, logout, recargar: cargarUsuario }}>
      {children}
    </AuthContext.Provider>
  )
}

export const useAuth = () => useContext(AuthContext)

export const esAdmin = (u) => u && (u.rol === 'admin')
