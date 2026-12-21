import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Plus, MessageSquare, Trash2, Clock, X, LogIn } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { MAX_SESSIONS_PER_USER } from '@/services/constants'

interface ChatSidebarProps {
  activeSessionId: string | null
  onSelectSession: (id: string | null) => void
  onNewChat: () => void
  open: boolean
  onClose: () => void
  onSessionsCountChange?: (count: number) => void
}

interface Session {
  id: string
  title: string
  messageCount: number
  updatedAt: any
}

export default function ChatSidebar({
  activeSessionId,
  onSelectSession,
  onNewChat,
  open,
  onClose,
  onSessionsCountChange,
}: ChatSidebarProps) {
  const { user, isAuthed } = useAuth()
  const [sessions, setSessions] = useState<Session[]>([])

  useEffect(() => {
    if (!user) {
      setSessions([])
      onSessionsCountChange?.(0)
      return
    }
    // IE-045: firestore-push yalnız dinamik import() ile yüklenir; cleanup, modül gelmeden iptal edilirse abonelik hemen kapanır.
    let iptal = false
    let unsub: (() => void) | undefined
    import('@/services/firestore-push').then((m) => {
      if (iptal) return
      unsub = m.watchSessions(user.uid, (rows: Session[]) => {
        const list = Array.isArray(rows) ? rows : []
        setSessions(list)
        onSessionsCountChange?.(list.length)
      })
    }).catch(() => {})
    return () => { iptal = true; unsub?.() }
  }, [user, onSessionsCountChange])

  async function handleDelete(e: React.MouseEvent, sid: string) {
    e.stopPropagation()
    if (!user) return
    if (!confirm('Bu sohbeti silmek istiyor musun?')) return
    try {
      const m = await import('@/services/firestore-push')
      await m.deleteSession(user.uid, sid)
      if (activeSessionId === sid) onNewChat()
    } catch (err) {
      console.warn('Sohbet silinemedi:', err)
    }
  }

  function formatDate(ts: any): string {
    if (!ts) return ''
    const d = ts.toDate ? ts.toDate() : new Date(ts)
    const now = new Date()
    const diff = (now.getTime() - d.getTime()) / 1000
    if (diff < 60) return 'şimdi'
    if (diff < 3600) return `${Math.floor(diff / 60)} dk önce`
    if (diff < 86400) return `${Math.floor(diff / 3600)} saat önce`
    if (diff < 86400 * 7) return `${Math.floor(diff / 86400)} gün önce`
    return d.toLocaleDateString('tr-TR')
  }

  const renderPanelBody = (isMobileDrawer: boolean) => {
    if (!isAuthed) {
      return (
        <div className="space-y-3 p-2 text-center">
          <MessageSquare size={28} className="mx-auto text-slate-500 mb-1" />
          <p className="text-sm text-slate-300 font-medium">
            Misafir Sohbet Modu
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Bu sekmedeki konuşman tarayıcında korunur. Tüm eski sohbetlerini cihazlar arasında saklamak için giriş yap.
          </p>
          <button
            type="button"
            onClick={() => { onNewChat(); onClose() }}
            className="btn-ghost w-full text-xs inline-flex items-center justify-center gap-1.5"
          >
            <Plus size={14} /> Yeni Sohbet Başlat
          </button>
          <Link
            to="/giris"
            onClick={onClose}
            className="btn-primary w-full text-xs inline-flex items-center justify-center gap-1.5"
          >
            <LogIn size={14} /> Bulutta Saklamak İçin Giriş Yap
          </Link>
        </div>
      )
    }

    return (
      <>
        <button
          type="button"
          onClick={() => { onNewChat(); onClose() }}
          className="btn-primary w-full mb-3 inline-flex items-center justify-center gap-2 text-sm py-2 shrink-0"
        >
          <Plus size={14} />
          Yeni Sohbet
        </button>

        <div className="text-[10px] text-slate-500 mb-3 text-center shrink-0">
          {sessions.length}/{MAX_SESSIONS_PER_USER} sohbet
          {sessions.length >= MAX_SESSIONS_PER_USER && (
            <span className="text-amber-400 ml-1">(en eskisi silinir)</span>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-1.5 min-h-0">
          <AnimatePresence>
            {sessions.length === 0 ? (
              <div className="text-center text-xs text-slate-500 py-8">
                Henüz kayıtlı sohbet yok.<br />
                &quot;Yeni Sohbet&quot; ile başla.
              </div>
            ) : (
              sessions.map((s) => {
                const active = s.id === activeSessionId
                return (
                  <div key={s.id} className="relative group">
                    <motion.div
                      role="button"
                      tabIndex={0}
                      layout
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0, x: -10 }}
                      onClick={() => onSelectSession(s.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault()
                          onSelectSession(s.id)
                        }
                      }}
                      className={`
                        w-full text-left p-3 rounded-xl transition-all cursor-pointer
                        ${active
                          ? 'bg-gradient-to-r from-brand-500/20 to-accent-500/20 border border-accent-500/30'
                          : 'hover:bg-white/5 border border-transparent'
                        }
                      `}
                    >
                      <div className="text-sm text-slate-200 line-clamp-2 leading-snug pr-7">
                        {s.title || 'Yeni Sohbet'}
                      </div>
                      <div className="flex items-center gap-2 mt-1 text-[10px] text-slate-500">
                        <Clock size={9} />
                        {formatDate(s.updatedAt)}
                        {s.messageCount > 0 && <span>· {s.messageCount} mesaj</span>}
                      </div>
                    </motion.div>
                    <button
                      type="button"
                      onClick={(e) => handleDelete(e, s.id)}
                      aria-label={`Sohbeti sil: ${s.title || 'Yeni Sohbet'}`}
                      className={`absolute top-2.5 right-2 p-1.5 rounded-lg text-slate-400 hover:text-rose-400 transition ${
                        isMobileDrawer
                          ? 'opacity-100'
                          : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100'
                      }`}
                      title="Sohbeti sil"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )
              })
            )}
          </AnimatePresence>
        </div>
      </>
    )
  }

  const mobileDrawer = (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="chat-drawer-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="lg:hidden fixed inset-0 bg-black/70 backdrop-blur-sm z-[70]"
          />
          <motion.aside
            key="chat-drawer-panel"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            aria-label="Mobil sohbet geçmişi"
            className="lg:hidden fixed inset-y-0 left-0 w-[min(88vw,320px)] h-[100dvh] z-[80] bg-slate-950/95 light-theme:bg-white border-r border-white/10 p-4 flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between mb-3 shrink-0">
              <h3 className="font-display font-semibold text-white text-sm flex items-center gap-2">
                <MessageSquare size={15} className="text-accent-400" />
                Sohbet Geçmişin
              </h3>
              <button
                type="button"
                onClick={onClose}
                aria-label="Sohbet menüsünü kapat"
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition"
              >
                <X size={18} />
              </button>
            </div>
            {renderPanelBody(true)}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  )

  return (
    <>
      {typeof document !== 'undefined' ? createPortal(mobileDrawer, document.body) : null}

      <aside className="hidden lg:flex flex-col w-72 shrink-0 card mr-4 self-start sticky top-24 max-h-[calc(100vh-7rem)] p-3">
        {isAuthed && (
          <div className="flex items-center justify-between mb-3 shrink-0">
            <h3 className="font-display font-semibold text-white text-sm flex items-center gap-2">
              <MessageSquare size={14} className="text-accent-400" />
              Sohbet Geçmişin
            </h3>
          </div>
        )}
        {renderPanelBody(false)}
      </aside>
    </>
  )
}
