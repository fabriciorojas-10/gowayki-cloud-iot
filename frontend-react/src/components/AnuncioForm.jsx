import { useEffect, useState } from 'react'
import { api, mensajeError } from '../api/cliente'
import Campo from './ui/Campo'

const VACIO = { titulo: '', descripcion: '', tipo: 'imagen', media_url: '', enlace: '', duracion_seg: 10 }

/**
 * Formulario para crear un anuncio (empresa o integrante).
 * Props: paraderos (opcional, para integrantes), onCreado(anuncio) → avisa al padre.
 */
export default function AnuncioForm({ paraderos, onCreado }) {
  const [datos, setDatos] = useState(VACIO)
  const [archivo, setArchivo] = useState(null)
  const [vista, setVista] = useState('')
  const [elegidos, setElegidos] = useState(paraderos?.map((p) => p.id) || [])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!archivo) { setVista(datos.media_url); return undefined }
    const url = URL.createObjectURL(archivo)
    setVista(url)
    return () => URL.revokeObjectURL(url)
  }, [archivo, datos.media_url])

  const cambiar = (e) => setDatos({ ...datos, [e.target.name]: e.target.value })

  const enviar = async (e) => {
    e.preventDefault()
    setEnviando(true)
    setError('')
    try {
      const form = new FormData()
      Object.entries(datos).forEach(([k, v]) => form.append(k, v))
      if (archivo) form.append('archivo', archivo)
      elegidos.forEach((id) => form.append('paraderos', id))
      const { data } = await api.post('/anuncios/', form)
      setDatos(VACIO)
      setArchivo(null)
      onCreado?.(data)
    } catch (err) {
      setError(mensajeError(err))
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form onSubmit={enviar} className="anuncio-form">
      <div className="anuncio-form-campos">
        <Campo etiqueta="Título" name="titulo" value={datos.titulo} onChange={cambiar} required maxLength={100} />
        <Campo etiqueta="Descripción" name="descripcion" value={datos.descripcion} onChange={cambiar} maxLength={255} />
        <div className="fila-campos">
          <Campo etiqueta="Tipo" como="select" name="tipo" value={datos.tipo} onChange={cambiar}>
            <option value="imagen">Imagen</option>
            <option value="video">Video</option>
          </Campo>
          <Campo etiqueta="Duración (s)" type="number" min={3} max={60} name="duracion_seg" value={datos.duracion_seg} onChange={cambiar} />
        </div>
        <Campo etiqueta="Archivo (vertical 1080×1920 recomendado)" type="file" name="archivo"
          accept={datos.tipo === 'video' ? 'video/mp4,video/webm' : 'image/png,image/jpeg,image/webp,image/svg+xml,image/gif'}
          onChange={(e) => setArchivo(e.target.files[0] || null)} />
        <Campo etiqueta="…o URL directa del archivo" name="media_url" value={datos.media_url} onChange={cambiar}
          placeholder="https://…/anuncio.jpg" ayuda="Enlace directo a la imagen o video (no YouTube ni TikTok)." />
        <Campo etiqueta="Enlace del QR" type="url" name="enlace" value={datos.enlace} onChange={cambiar}
          placeholder="https://tu-sitio.pe/promo" ayuda="Adónde lleva el código QR que se muestra en el paradero." />
        {paraderos?.length > 0 && (
          <div className="campo">
            <label>Mostrar en</label>
            {paraderos.map((p) => (
              <label key={p.id} className="check">
                <input type="checkbox" checked={elegidos.includes(p.id)}
                  onChange={(e) => setElegidos(e.target.checked ? [...elegidos, p.id] : elegidos.filter((x) => x !== p.id))} />
                {p.nombre}
              </label>
            ))}
          </div>
        )}
        {error && <div className="alerta alerta-error">{error}</div>}
        <button className="btn btn-primario btn-bloque" disabled={enviando}>{enviando ? 'Guardando…' : 'Guardar anuncio'}</button>
      </div>
      <div className="pantalla-mini">
        {vista ? (datos.tipo === 'video' ? <video src={vista} muted autoPlay loop playsInline /> : <img src={vista} alt="Vista previa" />)
          : <span>Vista previa del anuncio</span>}
      </div>
    </form>
  )
}
