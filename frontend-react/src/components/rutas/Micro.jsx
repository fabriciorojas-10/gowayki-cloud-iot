import { useState } from 'react'
import { acentoRuta, colorRuta } from '../../utils/espacio'

// Silueta de micro con los colores de la empresa, para las rutas que aún no tienen ilustración
function MicroSilueta({ color, acento }) {
  return (
    <svg viewBox="0 0 220 120" role="img" aria-hidden="true">
      <rect x="8" y="14" width="196" height="78" rx="16" fill={color} stroke={acento} strokeWidth="4" />
      <rect x="8" y="62" width="196" height="12" fill={acento} />
      <rect x="20" y="24" width="120" height="30" rx="6" fill="#0b0f19" opacity=".85" />
      <rect x="150" y="24" width="44" height="46" rx="6" fill="#0b0f19" opacity=".85" />
      <circle cx="52" cy="96" r="15" fill="#1e293b" stroke="#475569" strokeWidth="2" /><circle cx="52" cy="96" r="6" fill="#9ca3af" />
      <circle cx="162" cy="96" r="15" fill="#1e293b" stroke="#475569" strokeWidth="2" /><circle cx="162" cy="96" r="6" fill="#9ca3af" />
    </svg>
  )
}

/** Ilustración del micro de la ruta (dibujada a partir de fotos reales) o su silueta. */
export default function Micro({ ruta, className = '' }) {
  const [fallo, setFallo] = useState(false)
  if (ruta.micro && !fallo) {
    return <img className={`micro ${className}`} src={ruta.micro} alt={`Micro ${ruta.codigo}`} onError={() => setFallo(true)} />
  }
  return <span className={`micro micro-silueta ${className}`}><MicroSilueta color={colorRuta(ruta)} acento={acentoRuta(ruta)} /></span>
}
