import { useState } from 'react'
import { acentoRuta, colorRuta } from '../../utils/espacio'

// Pictograma de bus visto de frente, con los colores de la empresa, para las rutas que aún no tienen ilustración
function MicroSilueta({ color, acento }) {
  return (
    <svg viewBox="0 0 120 120" role="img" aria-hidden="true">
      <rect x="26" y="12" width="68" height="84" rx="14" fill={color} stroke={acento} strokeWidth="3" />
      <rect x="34" y="20" width="52" height="8" rx="4" fill="#0b0f19" opacity=".75" />
      <rect x="33" y="33" width="54" height="30" rx="6" fill="#0b0f19" opacity=".85" />
      <rect x="33" y="68" width="54" height="5" rx="2.5" fill={acento} />
      <circle cx="40" cy="83" r="5" fill="#fef3c7" /><circle cx="80" cy="83" r="5" fill="#fef3c7" />
      <rect x="31" y="96" width="12" height="12" rx="3" fill="#1e293b" /><rect x="77" y="96" width="12" height="12" rx="3" fill="#1e293b" />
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
