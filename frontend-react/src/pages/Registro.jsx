import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../api/cliente'
import Campo from '../components/ui/Campo'
import { useAuth } from '../context/AuthContext'

const INICIAL = { razon_social: '', ruc: '', rubro: '', sitio_web: '', nombre_contacto: '', telefono: '', email: '', username: '', password: '' }

// Validación en el navegador; Django vuelve a validar todo (RUC, correo y usuario únicos, contraseña)
function validar(d) {
  const e = {}
  if (!/^(10|15|17|20)\d{9}$/.test(d.ruc)) e.ruc = 'El RUC tiene 11 dígitos y empieza con 10, 15, 17 o 20.'
  if (!/^\S+@\S+\.\S+$/.test(d.email)) e.email = 'Correo no válido.'
  if (d.password.length < 8) e.password = 'Mínimo 8 caracteres.'
  if (!/^[\w.@+-]{3,}$/.test(d.username)) e.username = 'Solo letras, números y . @ + - _ (mínimo 3).'
  if (d.sitio_web && !/^https?:\/\//.test(d.sitio_web)) e.sitio_web = 'Debe empezar con http:// o https://'
  return e
}

export default function Registro() {
  const [datos, setDatos] = useState(INICIAL)
  const [errores, setErrores] = useState({})
  const [general, setGeneral] = useState('')
  const [enviando, setEnviando] = useState(false)
  const { login } = useAuth()
  const navegar = useNavigate()

  const campo = (name, etiqueta, extra = {}) => (
    <Campo etiqueta={etiqueta} name={name} value={datos[name]} error={errores[name]}
      onChange={(e) => setDatos({ ...datos, [name]: e.target.value })} {...extra} />
  )

  const enviar = async (e) => {
    e.preventDefault()
    const errs = validar(datos)
    setErrores(errs)
    setGeneral('')
    if (Object.keys(errs).length) return
    setEnviando(true)
    try {
      await api.post('/auth/registro/', datos)
      await login(datos.username, datos.password)
      navegar('/empresa', { replace: true })
    } catch (err) {
      const d = err.response?.data
      if (d && typeof d === 'object' && !d.detail) {
        setErrores(Object.fromEntries(Object.entries(d).map(([k, v]) => [k, [].concat(v).join(' ')])))
      } else {
        setGeneral('No se pudo registrar. Intenta de nuevo.')
      }
      setEnviando(false)
    }
  }

  return (
    <div className="caja-auth caja-auth-ancha tarjeta">
      <h1>Registra tu empresa</h1>
      <p className="vacio">Crea tu cuenta para publicar anuncios en los paraderos de GoWayki.</p>
      <form onSubmit={enviar} noValidate>
        <h3 className="sub">Empresa</h3>
        <div className="fila-campos">
          {campo('razon_social', 'Razón social', { required: true })}
          {campo('ruc', 'RUC', { inputMode: 'numeric', maxLength: 11, required: true })}
        </div>
        <div className="fila-campos">
          {campo('rubro', 'Rubro', { placeholder: 'Cafetería, academia, tienda…' })}
          {campo('sitio_web', 'Sitio web', { placeholder: 'https://' })}
        </div>
        <h3 className="sub">Contacto y acceso</h3>
        <div className="fila-campos">
          {campo('nombre_contacto', 'Nombre de contacto', { required: true })}
          {campo('telefono', 'Teléfono', { inputMode: 'tel' })}
        </div>
        {campo('email', 'Correo', { type: 'email', required: true })}
        <div className="fila-campos">
          {campo('username', 'Usuario', { autoComplete: 'username', required: true })}
          {campo('password', 'Contraseña', { type: 'password', autoComplete: 'new-password', required: true })}
        </div>
        {general && <div className="alerta alerta-error" style={{ marginBottom: 14 }}>{general}</div>}
        <button className="btn btn-primario btn-bloque" disabled={enviando}>{enviando ? 'Creando cuenta…' : 'Crear cuenta'}</button>
      </form>
      <p className="vacio" style={{ textAlign: 'center' }}>¿Ya tienes cuenta? <Link to="/login">Ingresa</Link></p>
    </div>
  )
}
