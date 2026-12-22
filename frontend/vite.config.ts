import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import path from 'path'
import { demo } from './demo/plugin'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'demo' && demo()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  server: {
    port: 3000,
    open: true,
  },
}))
