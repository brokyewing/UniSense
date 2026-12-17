/**
 * Uygulama başlatma: mevcut rotanın sayfa modülünü render'DAN ÖNCE yükler, sonra React'i bağlar.
 * Böylece prerender HTML'i (`#root` içi) ilk React çiziminde gerçek sayfayla DEĞİŞİR; arada boş/spinner
 * kare olmaz. (`createRoot.render` ilk commit'te kök içeriğini senkron değiştirir.)
 */
import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { AuthProvider } from '../contexts/AuthContext'
import { ThemeProvider } from '../contexts/ThemeContext'
import PWAInstallPrompt from '../components/PWAInstallPrompt'
import ErrorBoundary from '../components/ErrorBoundary'
import { AppRoutes, preloadRoute } from './appRoutes'

export async function start(container: HTMLElement): Promise<void> {
  await preloadRoute(window.location.pathname)
  ReactDOM.createRoot(container).render(
    <React.StrictMode>
      <ErrorBoundary>
        <ThemeProvider>
          <AuthProvider>
            <BrowserRouter>
              <AppRoutes />
              <PWAInstallPrompt />
            </BrowserRouter>
          </AuthProvider>
        </ThemeProvider>
      </ErrorBoundary>
    </React.StrictMode>,
  )
}