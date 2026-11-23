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

// Qué rutas se ven y cuál va destacada (con su mapa).
// Automático: la destacada rota entre las que están en servicio y la página cambia cada 2 rotaciones.
// manual = { rutaId?, pagina? } cuando alguien toca un micro o las flechas en la tablet.
export function vistaRutas({ rutas, foco, porPagina, manual = null }) {
  const lista = rutas || []
  const paginas = Math.max(1, Math.ceil(lista.length / porPagina))
  const enServicio = lista.filter((r) => r.en_servicio)
  const rotan = enServicio.length ? enServicio : lista
  let destacada = rotan.length ? rotan[foco % rotan.length] : null
  let pagina = Math.floor(foco / 2) % paginas
  if (manual) {
    const elegida = manual.rutaId != null ? lista.find((r) => r.id === manual.rutaId) : null
    if (elegida) destacada = elegida
    if (Number.isInteger(manual.pagina) && (elegida || manual.rutaId == null)) pagina = ((manual.pagina % paginas) + paginas) % paginas
  }
  return { destacada, pagina, paginas, visibles: lista.slice(pagina * porPagina, (pagina + 1) * porPagina) }
}

export function paginaSiguiente(actual, paginas, paso) {
  return (((actual + paso) % paginas) + paginas) % paginas
}
