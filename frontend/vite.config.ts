import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    strictPort: true,
    // La app y la API comparten dirección para que la cookie de sesión funcione.
    proxy: { '/api': 'http://127.0.0.1:8000' },
  },
})
