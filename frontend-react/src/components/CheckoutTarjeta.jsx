import { useEffect, useState } from 'react'
import { cobrar, obtenerConfigPagos } from '../api/pagos'
import { mensajeError } from '../api/cliente'
import { soles } from '../utils/espacio'
import Campo from './ui/Campo'

// Algoritmo de Luhn: valida el número de tarjeta antes de enviarlo
const luhn = (num) => {
  let suma = 0
  for (let i = 0; i < num.length; i++) {
    let d = Number(num[num.length - 1 - i])
    if (i % 2) { d *= 2; if (d > 9) d -= 9 }
    suma += d
  }
  return num.length >= 13 && suma % 10 === 0
}
const marca = (n) => (n.startsWith('4') ? 'Visa' : /^5[1-5]/.test(n) ? 'Mastercard' : /^3[47]/.test(n) ? 'Amex' : '')

function cargarCulqi() {
  if (window.Culqi) return Promise.resolve(window.Culqi)
  return new Promise((resolve, reject) => {
    const s = document.createElement('script')
    s.src = 'https://checkout.culqi.com/js/v4'
    s.onload = () => resolve(window.Culqi)
    s.onerror = () => reject(new Error('No se pudo cargar Culqi'))
    document.head.appendChild(s)
  })
}

/**
 * Pago con tarjeta. Con llaves de Culqi usa su checkout (la tarjeta nunca pasa por nuestro servidor);
 * sin llaves usa el modo simulado del servicio Spring Boot. Avisa el resultado con onPagado(resultado).
 */
export default function CheckoutTarjeta({ orden, email, descripcion, onPagado }) {
  const [config, setConfig] = useState(null)
  const [tarjeta, setTarjeta] = useState({ numero: '', vence: '', cvv: '', nombre: '' })
  const [correo, setCorreo] = useState(email || '')
  const [estado, setEstado] = useState({ enviando: false, error: '' })

  useEffect(() => {
    obtenerConfigPagos().then(setConfig).catch((e) => setEstado({ enviando: false, error: mensajeError(e) }))
  }, [])

  const numero = tarjeta.numero.replace(/\D/g, '')
  const enviar = async (token) => {
    setEstado({ enviando: true, error: '' })
    try {
      const r = await cobrar({ ordenCodigo: orden.codigo, token, email: correo })
      if (r.estado === 'APROBADO') onPagado(r)
      else setEstado({ enviando: false, error: r.mensaje || 'El pago fue rechazado.' })
    } catch (e) {
      setEstado({ enviando: false, error: mensajeError(e) })
    }
  }

  const pagarSimulado = (e) => {
    e.preventDefault()
    if (!luhn(numero)) return setEstado({ enviando: false, error: 'El número de tarjeta no es válido.' })
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(tarjeta.vence)) return setEstado({ enviando: false, error: 'La fecha de vencimiento debe ser MM/AA.' })
    if (!/^\d{3,4}$/.test(tarjeta.cvv)) return setEstado({ enviando: false, error: 'El CVV tiene 3 o 4 dígitos.' })
    enviar(`sim_${numero}`)
  }

  const pagarCulqi = async () => {
    try {
      const Culqi = await cargarCulqi()
      Culqi.publicKey = config.publicKey
      Culqi.settings({ title: 'GoWayki', currency: 'PEN', amount: Math.round(Number(orden.monto) * 100), description: descripcion })
      window.culqi = () => {
        if (Culqi.token) { Culqi.close(); enviar(Culqi.token.id) }
        else if (Culqi.closeEvent && !Culqi.error) setEstado({ enviando: false, error: '' }) // cerró el checkout sin pagar
        else setEstado({ enviando: false, error: Culqi.error?.user_message || 'No se pudo procesar la tarjeta.' })
      }
      Culqi.open()
    } catch (e) {
      setEstado({ enviando: false, error: e.message })
    }
  }

  if (!config && !estado.error) return <div className="estado"><div className="spinner" />Preparando el pago…</div>

  return (
    <div className="checkout">
      <div className="checkout-resumen">
        <span>{descripcion}</span>
        <b>{soles(orden.monto)}</b>
      </div>
      {config?.modo === 'simulado' && (
        <div className="alerta alerta-info">Modo de prueba: no se cobra dinero real. Usa 4111 1111 1111 1111 (aprobada) o 4000 0000 0000 0002 (rechazada), cualquier fecha futura y CVV.</div>
      )}
      <Campo etiqueta="Correo para la boleta" type="email" value={correo} onChange={(e) => setCorreo(e.target.value)} required />
      {config?.modo === 'culqi' ? (
        <button className="btn btn-primario btn-bloque" onClick={pagarCulqi} disabled={estado.enviando || !correo}>
          {estado.enviando ? 'Procesando…' : `Pagar ${soles(orden.monto)} con Culqi`}
        </button>
      ) : (
        <form onSubmit={pagarSimulado}>
          <div className="tarjeta-visual">
            <span>{marca(numero) || 'Tarjeta'}</span>
            <b>{(numero.padEnd(16, '•').match(/.{1,4}/g) || []).join(' ')}</b>
            <small>{tarjeta.nombre || 'NOMBRE DEL TITULAR'} · {tarjeta.vence || 'MM/AA'}</small>
          </div>
          <Campo etiqueta="Número de tarjeta" inputMode="numeric" autoComplete="cc-number" value={tarjeta.numero}
            onChange={(e) => setTarjeta({ ...tarjeta, numero: e.target.value.replace(/[^\d ]/g, '').slice(0, 19) })} required />
          <div className="fila-campos">
            <Campo etiqueta="Vence (MM/AA)" autoComplete="cc-exp" value={tarjeta.vence} placeholder="12/28"
              onChange={(e) => setTarjeta({ ...tarjeta, vence: e.target.value.slice(0, 5) })} required />
            <Campo etiqueta="CVV" inputMode="numeric" autoComplete="cc-csc" value={tarjeta.cvv}
              onChange={(e) => setTarjeta({ ...tarjeta, cvv: e.target.value.replace(/\D/g, '').slice(0, 4) })} required />
          </div>
          <Campo etiqueta="Titular" autoComplete="cc-name" value={tarjeta.nombre} onChange={(e) => setTarjeta({ ...tarjeta, nombre: e.target.value.toUpperCase() })} />
          <button className="btn btn-primario btn-bloque" disabled={estado.enviando}>
            {estado.enviando ? 'Procesando pago…' : `Pagar ${soles(orden.monto)}`}
          </button>
        </form>
      )}
      {estado.error && <div className="alerta alerta-error" style={{ marginTop: 12 }}>{estado.error}</div>}
    </div>
  )
}
