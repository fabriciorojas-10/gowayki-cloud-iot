// Iconos de línea (trazo 1.8, 24×24) para todo el portal: mismo estilo que los del panel IoT.
const TRAZOS = {
  pin: <><path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5c0 5.3-7 11.5-7 11.5z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  placa: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M5.5 8.2h9" strokeWidth="2.6" strokeDasharray="0.1 1.9" /><rect x="6" y="11.5" width="5" height="4.5" rx="0.8" /><path d="M17 10.5h5M17 14.5h5" /></>,
  pantalla: <><rect x="3" y="3" width="18" height="13" rx="2" /><path d="M8 21h8M12 16v5" /></>,
  boleta: <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5M9 13h6M9 17h4" /></>,
  externo: <><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" /></>,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  cerrar: <path d="M6 6l12 12M18 6L6 18" />,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  estrella: <path d="M12 3.5l2.6 5.3 5.9.900-4.3 4.1 1 5.8L12 16.8l-5.2 2.8 1-5.8-4.3-4.1 5.9-.900z" fill="currentColor" />,
  alerta: <><path d="M12 4L2.5 20h19z" /><path d="M12 10v4.5M12 17.5v.100" /></>,
  listo: <><circle cx="12" cy="12" r="9" /><path d="M8 12.3l2.8 2.8L16 9.8" /></>,
  vacio: <><path d="M3.5 13.5l3-8h11l3 8v5a1.5 1.5 0 0 1-1.5 1.5H5a1.5 1.5 0 0 1-1.5-1.5z" /><path d="M3.5 13.5h5l1 2.5h5l1-2.5h5" /></>,
  sol: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" /></>,
  luna: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  wifi: <><path d="M2.5 9a14 14 0 0 1 19 0M5.5 12.5a9.5 9.5 0 0 1 13 0M8.5 16a5 5 0 0 1 7 0" /><circle cx="12" cy="19.3" r="0.9" fill="currentColor" /></>,
  sinWifi: <><path d="M3 3l18 18M8.5 16a5 5 0 0 1 7 0M5.5 12.5a9.5 9.5 0 0 1 4-2.3M2.5 9a14 14 0 0 1 4.3-2.9M10.5 5.1a14 14 0 0 1 11 3.9M14.5 10.3a9.5 9.5 0 0 1 4 2.2" /><circle cx="12" cy="19.3" r="0.9" fill="currentColor" /></>,
}

export default function Icono({ nombre, tam = '1.05em', className = '', ...resto }) {
  return (
    <svg className={`icono ${className}`} width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...resto}>
      {TRAZOS[nombre]}
    </svg>
  )
}
