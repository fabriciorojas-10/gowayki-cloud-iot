import { useEffect, useState } from 'react'
import { QRCodeSVG } from 'qrcode.react'

// Vista previa de la pantalla del paradero: rota los anuncios con su QR
export default function PantallaPreview({ anuncios, segundosMax = 6 }) {
  const [i, setI] = useState(0)
  useEffect(() => {
    if (!anuncios?.length) return undefined
    const a = anuncios[i % anuncios.length]
    const t = setTimeout(() => setI((x) => (x + 1) % anuncios.length), Math.min(a.duracion_seg, segundosMax) * 1000)
    return () => clearTimeout(t)
  }, [i, anuncios, segundosMax])

  if (!anuncios?.length) return <div className="pantalla-mini"><span>Sin anuncios</span></div>
  const a = anuncios[i % anuncios.length]
  return (
    <div className="pantalla-mini">
      {a.tipo === 'video' ? <video key={a.url} src={a.url} muted autoPlay playsInline /> : <img key={a.url} src={a.url} alt={a.titulo} />}
      {a.qr_url && <div className="qr-mini"><QRCodeSVG value={a.qr_url} size={64} /></div>}
      <div className="pantalla-pie"><b>{a.titulo}</b><span>{i % anuncios.length + 1}/{anuncios.length}</span></div>
    </div>
  )
}
