# Paradero Digital GoWayki — Frontend (React + Vite)

| Ruta | Pantalla | Acceso |
|---|---|---|
| `/` | Portada (o el espacio del integrante si se entra por `<integrante>.paradero.…`) | público |
| `/planes` | Planes de publicidad | público |
| `/registro`, `/login` | Registro de empresa (RUC) e ingreso con JWT | público |
| `/empresa` | Anuncios, métricas, campañas, órdenes y boletas | empresa |
| `/empresa/campania` | Asistente: anuncio → plan → paraderos → pago con tarjeta | empresa |
| `/admin-panel` | Ingresos, aprobación de anuncios, órdenes y pantallas | admin |
| `/espacio/:subdominio` | Espacio de un integrante (sus paraderos; si es su sesión, sus anuncios) | público / integrante |
| `/paradero/:id` | Pantalla del paradero a pantalla completa (Raspberry Pi) | público |

## Desarrollo

```bash
npm install
DJANGO_URL=http://127.0.0.1:8000 PAGOS_URL=http://127.0.0.1:8081 npm run dev
```

Vite reenvía `/api/pagos` a Spring Boot y `/api`, `/r`, `/static`, `/media` a Django. Para probar un espacio
en local: `http://localhost:5173/?espacio=sharon`.

## Estructura

- `src/api/` — clientes axios (Django con renovación automática del JWT; Spring Boot de pagos)
- `src/context/AuthContext.jsx` — sesión compartida (Context)
- `src/hooks/useApi.js` — petición con estados cargando / éxito / error
- `src/components/` — Layout, rutas protegidas por rol, formularios y componentes de UI
- `src/pages/` — páginas por tipo de usuario

`npm run build` genera `dist/`, que NGINX sirve en producción (ver `deploy/paradero/`).
