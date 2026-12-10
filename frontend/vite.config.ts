import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // In development the API is the Docker stack (compose.override.yaml). In production the
    // backend serves this build itself, so there is never a cross-origin request.
    proxy: { '/api': 'http://127.0.0.1:8090' },
  },
})
