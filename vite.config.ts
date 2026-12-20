import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  // Base relativa: la app funciona en local y en GitHub Pages
  // (donde se sirve bajo /<nombre-del-repositorio>/).
  base: './',
  plugins: [react()],
})
