import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// En desarrollo, /api y /r van a Django; /api/pagos a Spring Boot. En producción lo hace NGINX.
const DJANGO = process.env.DJANGO_URL || 'http://127.0.0.1:8000'
const PAGOS = process.env.PAGOS_URL || 'http://127.0.0.1:8081'

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    proxy: {
      '/api/pagos': PAGOS,
      '/api': DJANGO,
      '/r/': DJANGO,
      '/static': DJANGO,
      '/media': DJANGO,
    },
  },
  build: { chunkSizeWarningLimit: 700 },
})
