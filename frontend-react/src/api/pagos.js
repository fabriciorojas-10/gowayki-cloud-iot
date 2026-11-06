import axios from 'axios'

// Servicio Spring Boot de pagos (Culqi o modo simulado). NGINX lo publica en /api/pagos.
export const pagos = axios.create({ baseURL: import.meta.env.VITE_PAGOS_URL || '/api/pagos' })

export const obtenerConfigPagos = () => pagos.get('/config').then((r) => r.data)

// 201 = aprobado; 402 = tarjeta rechazada (también trae el detalle del pago)
export const cobrar = (datos) =>
  pagos.post('/cobrar', datos).then((r) => r.data).catch((e) => {
    if (e.response?.status === 402) return e.response.data
    throw e
  })

// Boleta del último pago aprobado de una orden: el código (UUID) de la orden sirve de llave
export const urlBoletaOrden = (codigo) => `${pagos.defaults.baseURL}/ordenes/${codigo}/boleta.pdf`
