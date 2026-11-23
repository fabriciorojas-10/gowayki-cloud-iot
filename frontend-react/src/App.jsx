import { Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import RutaProtegida from './components/RutaProtegida'
import Inicio from './pages/Inicio'
import Planes from './pages/Planes'
import Login from './pages/Login'
import Registro from './pages/Registro'
import NoEncontrado from './pages/NoEncontrado'
import PanelEmpresa from './pages/empresa/PanelEmpresa'
import NuevaCampania from './pages/empresa/NuevaCampania'
import PanelAdmin from './pages/admin/PanelAdmin'
import Espacio from './pages/espacio/Espacio'
import Kiosco from './pages/kiosco/Kiosco'
import { espacioDelHost } from './utils/espacio'

export default function App() {
  // En <integrante>.paradero.<dominio> la portada es el espacio de ese integrante
  const espacio = espacioDelHost()
  return (
    <Routes>
      {/* Pantalla del paradero (Raspberry Pi en modo kiosco): sin menú ni pie */}
      <Route path="/paradero/:id" element={<Kiosco />} />
      <Route element={<Layout espacio={espacio} />}>
        <Route index element={espacio ? <Espacio subdominio={espacio} /> : <Inicio />} />
        <Route path="planes" element={<Planes />} />
        <Route path="login" element={<Login />} />
        <Route path="registro" element={<Registro />} />
        <Route path="espacio/:subdominio" element={<Espacio />} />
        <Route path="empresa" element={<RutaProtegida roles={['empresa']}><PanelEmpresa /></RutaProtegida>} />
        <Route path="empresa/campania" element={<RutaProtegida roles={['empresa']}><NuevaCampania /></RutaProtegida>} />
        <Route path="admin-panel" element={<RutaProtegida roles={['admin']}><PanelAdmin /></RutaProtegida>} />
        <Route path="*" element={<NoEncontrado />} />
      </Route>
    </Routes>
  )
}
