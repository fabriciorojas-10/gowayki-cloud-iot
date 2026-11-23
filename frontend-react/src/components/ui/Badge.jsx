const COLORES = {
  aprobado: 'verde', activa: 'verde', pagada: 'verde',
  pendiente: 'ambar', pendiente_pago: 'ambar', borrador: 'ambar',
  rechazado: 'rojo', fallida: 'rojo', cancelada: 'rojo', anulada: 'rojo',
  finalizada: '', pagada_revision: 'azul',
}
const TEXTOS = {
  pendiente_pago: 'Pendiente de pago', pendiente: 'Pendiente', aprobado: 'Aprobado', rechazado: 'Rechazado',
  activa: 'Activa', pagada: 'Pagada', fallida: 'Rechazada', finalizada: 'Finalizada', cancelada: 'Cancelada',
  borrador: 'Borrador', anulada: 'Anulada',
}

export default function Badge({ estado, children, color }) {
  const c = color || COLORES[estado] || ''
  return <span className={`badge ${c ? 'badge-' + c : ''}`}>{children || TEXTOS[estado] || estado}</span>
}
