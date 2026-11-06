import { useCallback, useEffect, useState } from 'react'
import { api, mensajeError } from '../api/cliente'

/**
 * Hook para pedir datos a la API con los tres estados de una petición: cargando, éxito y error.
 * `url` puede ser null para no pedir nada todavía.
 */
export function useApi(url, { transformar = (d) => d, intervalo = 0 } = {}) {
  const [datos, setDatos] = useState(null)
  const [cargando, setCargando] = useState(Boolean(url))
  const [error, setError] = useState('')

  const cargar = useCallback(async (silencioso = false) => {
    if (!url) return
    if (!silencioso) setCargando(true)
    try {
      const { data } = await api.get(url)
      setDatos(transformar(data))
      setError('')
    } catch (e) {
      setError(mensajeError(e))
    } finally {
      setCargando(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url])

  useEffect(() => {
    cargar()
    if (!intervalo) return undefined
    const id = setInterval(() => cargar(true), intervalo)
    return () => clearInterval(id)
  }, [cargar, intervalo])

  return { datos, setDatos, cargando, error, recargar: cargar }
}
