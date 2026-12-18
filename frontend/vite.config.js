import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import path from 'path'

export default defineConfig({
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  plugins: [react()],
  server: {
    port: 5174,
    proxy: {
      '/api': {
        target: 'http://localhost:8002',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2020',
    cssCodeSplit: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks: {
          // `react/jsx-runtime` BİLEREK listede değil: nesne biçimli manualChunks runtime'ı react-vendor'a taşımıyor,
          // yalnız react-vendor → ui-vendor importu ekliyordu (döngü). Kazanç zaten @dnd-kit'in ui-vendor'dan çıkması.
          'react-vendor': ['react', 'react-dom', 'react-router-dom'],
          // three / @react-three BİLEREK listelenmez: yalnız tembel `BackgroundScene` parçasına girer.
          // Nesne biçimli manualChunks ile ayrı `three-*` parçası paylaşılan yardımcıları (`_extends` vb.)
          // da içine çekiyor ve giriş betiği onu statik import ederek three'yi kritik yola sokuyordu.
          'firebase-app': ['firebase/app'],
          'firebase-auth': ['firebase/auth'],
          'firebase-firestore': ['firebase/firestore'],
          'firebase-storage': ['firebase/storage'],
          'firebase-messaging': ['firebase/messaging'],
          // @dnd-kit BİLEREK listede değil: yalnız `TercihList` kullanıyor; kendi sayfa parçasıyla yüklensin.
          'ui-vendor': ['framer-motion', 'lucide-react'],
        },
      },
    },
    esbuild: false,
  },
})
