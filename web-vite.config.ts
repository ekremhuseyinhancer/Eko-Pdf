import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [vue()],
  base: './',
  build: { outDir: 'docs/editor', emptyOutDir: true, rollupOptions: { input: 'web.html' } },
})
