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
export const colorRuta = (r) => (r.color ? `#${r.color.replace('#', '')}` : '#475569')
// Texto blanco u oscuro según qué tan claro sea el color de fondo
export function textoSobre(hex) {
  const h = hex.replace('#', '')
  if (h.length < 6) return '#fff'
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16))
  return (r * 299 + g * 587 + b * 114) / 1000 > 160 ? '#111827' : '#fff'
}

// Color fuerte de la empresa, para trazados y textos (el CSS lo aclara sobre el fondo oscuro). Los micros blancos
// o plateados (Albotran, Cono Norte...) usan el color de sus franjas.
export const acentoRuta = (r) => r.corredor?.acento || colorRuta(r)
// Borde para que un chip blanco o muy claro no se pierda sobre el fondo
export const bordeRuta = (r) => (textoSobre(colorRuta(r)) === '#111827' ? acentoRuta(r) : colorRuta(r))
// 'Avenida Mariscal Castilla' -> 'Av. Mariscal Castilla'
export const calleCorta = (c) => c
  .replace(/^Avenida /, 'Av. ').replace(/^Calle /, 'Ca. ').replace(/^Pasaje /, 'Psje. ')
  .replace(/^Carretera /, 'Carr. ').replace(/^Prolongación /, 'Prol. ').replace(/^Urbanización /, 'Urb. ')
