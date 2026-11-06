import axios from 'axios'

// Cliente de la API de Django. Guarda los tokens JWT y renueva el de acceso cuando vence.
const ACCESO = 'gw_acceso'
const REFRESCO = 'gw_refresco'

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL || '/api' })

export const tokens = {
  guardar({ access, refresh }) {
    localStorage.setItem(ACCESO, access)
    if (refresh) localStorage.setItem(REFRESCO, refresh)
  },
  limpiar() {
    localStorage.removeItem(ACCESO)
    localStorage.removeItem(REFRESCO)
  },
  acceso: () => localStorage.getItem(ACCESO),
}

api.interceptors.request.use((config) => {
  const t = tokens.acceso()
  if (t) config.headers.Authorization = `Bearer ${t}`
  return config
})

let renovando = null
api.interceptors.response.use(
  (r) => r,
  async (error) => {
    const original = error.config
    const refresh = localStorage.getItem(REFRESCO)
    if (error.response?.status === 401 && refresh && !original._reintento && !original.url.includes('/auth/')) {
      original._reintento = true
      try {
        renovando = renovando || axios.post('/api/auth/token/refresh/', { refresh })
        const { data } = await renovando
        tokens.guardar({ access: data.access })
        return api(original)
      } catch {
        tokens.limpiar()
        window.dispatchEvent(new Event('gw:sesion-expirada'))
      } finally {
        renovando = null
      }
    }
    return Promise.reject(error)
  },
)

// Convierte la respuesta de error de DRF en un mensaje legible en español
export function mensajeError(error) {
  const d = error?.response?.data
  if (!error?.response) return 'No hay conexión con el servidor. Intenta de nuevo.'
  if (typeof d === 'string') return `Error ${error.response.status}`
  if (d?.detail) return d.detail
  if (d?.error) return d.error
  if (d && typeof d === 'object') {
    return Object.entries(d).map(([campo, v]) => {
      const texto = [].concat(v).join(' ')
      return campo === 'non_field_errors' ? texto : `${campo.replaceAll('_', ' ')}: ${texto}`
    }).join(' · ')
  }
  return 'Ocurrió un error inesperado.'
}

// Las listas de DRF vienen paginadas ({count, results}); esto devuelve siempre un arreglo
export const lista = (data) => (Array.isArray(data) ? data : data?.results || [])
