import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { esAdmin, useAuth } from '../context/AuthContext'
import Icono from './ui/Icono'

export default function Layout({ espacio }) {
  const { usuario, logout } = useAuth()
  const [abierto, setAbierto] = useState(false)
  const navegar = useNavigate()
  const salir = () => { logout(); navegar('/') }
  // Tema claro/oscuro: se guarda en el navegador (index.html lo aplica antes de pintar)
  const cambiarTema = () => {
    const claro = document.documentElement.classList.toggle('light')
    try { localStorage.setItem('theme', claro ? 'light' : 'dark') } catch { /* modo privado */ }
  }

  return (
    <>
      <header className="nav">
        <Link to="/" className="marca" onClick={() => setAbierto(false)}>
          <img src="/gowayki-logo-oscuro.png" alt="GoWayki" className="marca-logo oscuro" />
          <img src="/gowayki-logo.png" alt="" className="marca-logo claro" />
          <small className="marca-sub">{espacio ? `Espacio de ${espacio}` : 'Paradero Digital'}</small>
        </Link>
        <button className="nav-menu-btn" onClick={() => setAbierto(!abierto)} aria-label="Menú"><Icono nombre={abierto ? 'cerrar' : 'menu'} /></button>
        <nav className={`nav-links ${abierto ? 'abierto' : ''}`} onClick={() => setAbierto(false)}>
          {!espacio && <NavLink to="/" end>Inicio</NavLink>}
          {!espacio && <NavLink to="/planes">Planes</NavLink>}
          {usuario?.rol === 'empresa' && <NavLink to="/empresa" end>Mi panel</NavLink>}
          {usuario?.rol === 'empresa' && <NavLink to="/empresa/campania">Contratar</NavLink>}
          {esAdmin(usuario) && <NavLink to="/admin-panel">Panel GoWayki</NavLink>}
          {usuario?.rol === 'integrante' && !espacio && <NavLink to={`/espacio/${usuario.subdominio}`}>Mi espacio</NavLink>}
          <button type="button" className="btn btn-secundario btn-tema" onClick={(e) => { e.stopPropagation(); cambiarTema() }}
            title="Cambiar entre modo oscuro y claro" aria-label="Cambiar tema">
            <Icono nombre="luna" className="luna" /><Icono nombre="sol" className="sol" />
          </button>
          {usuario ? (
            <>
              <span className="badge">{usuario.nombre || usuario.username}</span>
              <button className="btn btn-secundario btn-chico" onClick={salir}>Salir</button>
            </>
          ) : (
            <>
              <NavLink to="/login">Ingresar</NavLink>
              {!espacio && <Link to="/registro" className="btn btn-primario btn-chico">Anunciar mi empresa</Link>}
            </>
          )}
        </nav>
      </header>
      <main className="contenido"><Outlet /></main>
      <footer className="pie">
        GoWayki · Paradero Digital de Arequipa · Rutas y paraderos: GTFS de Trufi Association (ODbL), © colaboradores de OpenStreetMap
      </footer>
    </>
  )
}
