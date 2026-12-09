import { defineConfig } from 'vite'
import preact from '@preact/preset-vite'

// base './' → the built site works from any folder or domain (hash routes, no server rules needed)
export default defineConfig({
  base: './',
  plugins: [preact()],
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
  server: { host: true },
})
