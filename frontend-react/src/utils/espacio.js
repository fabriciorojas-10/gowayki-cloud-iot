// Si la app se abre en <integrante>.paradero.<dominio>, devuelve el subdominio del integrante.
const INTEGRANTES = ['sebastian', 'nicolas', 'leonardo', 'avril', 'sharon']

export function espacioDelHost(hostname = window.location.hostname) {
  const partes = hostname.split('.')
  if (partes.length > 3 && partes[1] === 'paradero' && INTEGRANTES.includes(partes[0])) return partes[0]
  // En desarrollo: ?espacio=sharon
  const q = new URLSearchParams(window.location.search).get('espacio')
  return INTEGRANTES.includes(q) ? q : null
}

export const soles = (n) => `S/ ${Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fecha = (iso) => (iso ? new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—')

// Código corto de una ruta para los chips ("7A: Huarangal" → "7A")
export const rutaCorta = (r) => (r.codigo || '•').split(':')[0].trim()
export const colorRuta = (r) => (r.color ? `#${r.color.replace('#', '')}` : '#111827')
// Texto blanco u oscuro según qué tan claro sea el color de fondo
export function textoSobre(hex) {
  const h = hex.replace('#', '')
  if (h.length < 6) return '#fff'
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111827' : '#fff'
}
