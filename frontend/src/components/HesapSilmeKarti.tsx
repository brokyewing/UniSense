import { useState } from 'react'
import { Trash2, Loader2, AlertCircle } from 'lucide-react'

interface Props {
  user: any
  /** Silme başladığında true, hata ile bittiğinde false (Profil, /giris yönlendirmesini bastırır). */
  onDeletingChange?: (active: boolean) => void
  /** Hesap başarıyla silindi (oturum kapandı, yerel veriler temizlendi). */
  onDeleted: () => void
  /**
   * Sunucu oturumu geçersiz buldu ve çıkış yapıldı (kod `oturum`). Kart kaybolacağı için
   * açıklama üst bileşene verilir; kullanıcıya neden çıkış yapıldığı gösterilmeli.
   */
  onSessionEnded?: (message: string) => void
}

/**
 * Onaylı hesap silme kartı. Profil → Hesap sekmesi ve /hesap-silme sayfası ortak kullanır.
 * Google kullanıcısı "SİL" yazarak onaylar (sonra Google penceresi açılır); e-posta kullanıcısı şifresini girer.
 */
export default function HesapSilmeKarti({ user, onDeletingChange, onDeleted, onSessionEnded }: Props) {
  const [showConfirm, setShowConfirm] = useState(false)
  const [password, setPassword] = useState('')
  const [confirmText, setConfirmText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // IE-045: auth.ts'e statik bağımlılık kurmamak için getAuthProvider mantığı (auth.ts:229-235) burada senkron uygulanır.
  const providers = user?.providerData?.map((p: any) => p.providerId) || []
  const isGoogle = providers.includes('google.com')

  async function handleDelete() {
    setError(null)
    if (isGoogle && confirmText.trim().toLocaleUpperCase('tr-TR') !== 'SİL') {
      setError('Onaylamak için SİL yazmalısın')
      return
    }
    if (!isGoogle && !password) {
      setError('Mevcut şifreni girmelisin')
      return
    }
    setDeleting(true)
    onDeletingChange?.(true)
    try {
      // IE-045: hesapSilme servisi yalnız dinamik import() ile yüklenir.
      const m = await import('@/services/hesapSilme')
      await m.hesabiSil(user, isGoogle ? undefined : password)
      onDeleted()
    } catch (e: any) {
      onDeletingChange?.(false)
      const metin = await import('@/services/hesapSilme').then((m) => m.authHataMetni(e)).catch(() => 'Hesap silinemedi.')
      setError(metin)
      if (e?.kod === 'oturum') onSessionEnded?.(metin)
    } finally {
      setDeleting(false)
    }
  }

  return (
    <div className="card border-rose-500/30 bg-rose-500/5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-rose-300 flex items-center gap-2">
            <Trash2 size={16} /> Hesabı ve Verileri Kalıcı Sil
          </h3>
          <p className="text-xs text-slate-400 mt-1">
            Giriş hesabın, tüm sınav profillerin, tercih listelerin, çalışma kayıtların, notların,
            sohbet geçmişin ve yerel verilerin kalıcı olarak silinir. Bu işlem geri alınamaz.
          </p>
        </div>
        {!showConfirm && (
          <button
            type="button"
            onClick={() => {
              setError(null)
              setShowConfirm(true)
            }}
            className="px-3 py-2 rounded-xl text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/30 transition shrink-0"
          >
            Hesabımı Sil
          </button>
        )}
      </div>

      {showConfirm && (
        <div className="pt-3 border-t border-rose-500/20 space-y-3">
          {isGoogle ? (
            <div>
              <label htmlFor="delete-account-confirm" className="text-xs text-slate-300 mb-1 block">
                Onaylamak için aşağıya <strong className="text-rose-300">SİL</strong> yaz
                (sonraki adımda Google ile yeniden doğrulama penceresi açılır)
              </label>
              <input
                id="delete-account-confirm"
                type="text"
                autoComplete="off"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="SİL"
                className="input-glass border-rose-500/30 focus:border-rose-400"
              />
            </div>
          ) : (
            <div>
              <label htmlFor="delete-account-password" className="text-xs text-slate-300 mb-1 block">
                Güvenlik için mevcut şifreni gir
              </label>
              <input
                id="delete-account-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Mevcut şifren"
                className="input-glass border-rose-500/30 focus:border-rose-400"
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="text-sm rounded-xl px-4 py-3 flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 text-rose-300"
            >
              <AlertCircle size={14} />
              {error}
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="px-4 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white inline-flex items-center gap-2 transition disabled:opacity-50"
            >
              {deleting ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />}
              Kalıcı Olarak Sil
            </button>
            <button
              type="button"
              disabled={deleting}
              onClick={() => {
                setShowConfirm(false)
                setPassword('')
                setConfirmText('')
                setError(null)
              }}
              className="btn-ghost text-xs px-4 py-2 disabled:opacity-50"
            >
              Vazgeç
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
