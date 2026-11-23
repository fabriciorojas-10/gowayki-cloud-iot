// Modo de la pantalla del paradero (/paradero/:id).
//
// - Monitor (por defecto): la Raspberry con su monitor; los anuncios están siempre a la vista.
// - Tablet (?pantalla=tablet): solo rutas; si nadie toca la pantalla durante `espera` segundos
//   (15 por defecto) los anuncios pasan a pantalla completa, y un toque vuelve a las rutas.

const ESPERA_DEFECTO = 15

export function modoPantalla(search) {
  const q = new URLSearchParams(search || '')
  const espera = Number.parseInt(q.get('espera'), 10)
  return {
    tablet: q.get('pantalla') === 'tablet',
    esperaSeg: Number.isFinite(espera) ? Math.min(600, Math.max(5, espera)) : ESPERA_DEFECTO,
  }
}

// Cuenta regresiva de inactividad. alCambiar(true) = mostrar anuncios; alCambiar(false) = volver a rutas.
export function crearInactividad(esperaSeg, alCambiar) {
  let timer = null
  let enAnuncios = false
  const programar = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      enAnuncios = true
      alCambiar(true)
    }, esperaSeg * 1000)
  }
  return {
    iniciar: programar,
    toque() {
      if (enAnuncios) {
        enAnuncios = false
        alCambiar(false)
      }
      programar()
    },
    detener() {
      clearTimeout(timer)
      timer = null
    },
  }
}
