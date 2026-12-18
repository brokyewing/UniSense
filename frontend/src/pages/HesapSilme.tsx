import { useState } from 'react'
import { motion } from 'framer-motion'
import { Link } from 'react-router-dom'
import { Trash2, Check, Mail, LogIn, ListChecks, Clock, Info } from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'
import HesapSilmeKarti from '../components/HesapSilmeKarti'
import { useAuth } from '../contexts/AuthContext'
import { donusIsaretle } from '@/services/girisDonusu'

const SILINENLER = [
  'Profilin ve sınav bilgilerin (puan, sıralama, tercih ettiğin şehirler)',
  'Tercih listelerin',
  'Çalışma kayıtların: konu ilerlemesi, denemeler, planın ve istatistiklerin',
  'Notların',
  'Yapay zekâ ile yaptığın sohbetler ve soru geçmişin',
  'Sıralamadaki kaydın',
  'Giriş hesabın (e-posta veya Google ile giriş)',
]

const MAIL = 'iletisim@unisense.com.tr'

export default function HesapSilme() {
  const { user, isAuthed, loading } = useAuth()
  const [silindi, setSilindi] = useState(false)
  // Sunucu oturumu geçersiz bulup çıkış yaptırdığında kart kaybolur; nedeni burada göster.
  const [oturumMesaji, setOturumMesaji] = useState<string | null>(null)

  return (
    <>
      <BackgroundScene />

      <div className="space-y-6 max-w-3xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: -16 }}
          animate={{ opacity: 1, y: 0 }}
          className="text-center pt-4"
        >
          <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs font-medium mb-4">
            <Trash2 size={12} />
            Hesap ve veri silme
          </div>
          <h1 className="text-3xl md:text-5xl font-display font-bold text-white mb-3">
            Hesabını ve <span className="gradient-text">Verilerini Sil</span>
          </h1>
          <p className="text-sm text-slate-400">
            UniSense hesabını istediğin zaman, uygulamayı yeniden kurmana gerek kalmadan silebilirsin.
          </p>
        </motion.div>

        <section className="card space-y-3" aria-labelledby="nasil-silinir">
          <h2 id="nasil-silinir" className="font-semibold text-white flex items-center gap-2">
            <ListChecks size={16} /> Hesap nasıl silinir?
          </h2>
          <ol className="list-decimal ml-5 space-y-1.5 text-sm text-slate-300">
            <li>UniSense uygulamasında ya da web sitesinde hesabınla giriş yap.</li>
            <li>
              <strong className="text-white">Profil → Hesap</strong> sekmesinde{' '}
              <strong className="text-white">Hesabımı Sil</strong> düğmesine bas.
            </li>
            <li>Onayla: e-posta ile girdiysen şifreni yaz, Google ile girdiysen SİL yaz ve Google doğrulamasını tamamla.</li>
          </ol>
          <p className="text-sm text-slate-400">
            Uygulamaya erişemiyorsan aynı işlemi aşağıdan, bu sayfa üzerinden de yapabilirsin.
          </p>
        </section>

        <section className="card space-y-3" aria-labelledby="neler-silinir">
          <h2 id="neler-silinir" className="font-semibold text-white flex items-center gap-2">
            <Check size={16} /> Neler silinir?
          </h2>
          <ul className="space-y-1.5 text-sm text-slate-300">
            {SILINENLER.map((s) => (
              <li key={s} className="flex gap-2">
                <span className="text-rose-300" aria-hidden="true">•</span>
                <span>{s}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card space-y-3" aria-labelledby="ne-kadar-surer">
          <h2 id="ne-kadar-surer" className="font-semibold text-white flex items-center gap-2">
            <Clock size={16} /> Ne kadar sürer, neler kalabilir?
          </h2>
          <p className="text-sm text-slate-300">
            Silme <strong className="text-white">anında</strong> yapılır ve geri alınamaz.
          </p>
          <p className="text-sm text-slate-300 flex gap-2">
            <Info size={16} className="shrink-0 mt-0.5 text-slate-400" />
            <span>
              Güvenlik ve hata kayıtları sınırlı bir süre saklanır; yapay zekâ ve hata izleme hizmet
              sağlayıcılarındaki kopyalar kendi saklama sürelerine tabidir. Ayrıca kimliğinle
              ilişkilendirilmeyen anonim kullanım istatistikleri kalabilir. Ayrıntılar için{' '}
              <Link to="/gizlilik" className="text-accent-300 hover:underline">Gizlilik Politikası</Link>&apos;na bak.
            </span>
          </p>
        </section>

        <section className="space-y-3" aria-labelledby="sil-bolumu">
          <h2 id="sil-bolumu" className="sr-only">Hesabı sil</h2>
          {oturumMesaji && (
            <div role="alert" className="card border-amber-500/30 bg-amber-500/5 text-sm text-amber-100 space-y-2">
              <p>{oturumMesaji} Hesabın silinmedi.</p>
              <Link to="/giris" className="text-accent-300 hover:underline">Giriş yap</Link>
            </div>
          )}
          {silindi ? (
            <div role="status" className="card border-emerald-500/30 bg-emerald-500/5 text-sm text-emerald-200 flex items-start gap-2">
              <Check size={16} className="shrink-0 mt-0.5" />
              <span>Hesabın ve verilerin silindi. Çıkış yapıldı.</span>
            </div>
          ) : loading ? (
            <div className="card text-sm text-slate-400" role="status">Yükleniyor…</div>
          ) : isAuthed && user ? (
            <HesapSilmeKarti user={user} onDeleted={() => setSilindi(true)} onSessionEnded={setOturumMesaji} />
          ) : (
            <div className="card space-y-3">
              <p className="text-sm text-slate-300">
                Hesabını silmek için önce giriş yapmalısın. Girişten sonra bu sayfaya döneceksin.
              </p>
              <div className="flex flex-wrap gap-3">
                <Link
                  to="/giris"
                  onClick={() => donusIsaretle('/hesap-silme')}
                  className="btn-primary inline-flex items-center gap-2 text-sm"
                >
                  <LogIn size={14} />
                  Giriş yap ve sil
                </Link>
                <a
                  href={`mailto:${MAIL}?subject=Hesap%20Silme%20Talebi`}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white/5 border border-white/10 text-slate-300 hover:bg-white/10 text-sm transition"
                >
                  <Mail size={14} />
                  E-posta ile talep et
                </a>
              </div>
              <p className="text-xs text-slate-400">
                Giriş yapamıyorsan, hesabına kayıtlı e-posta adresinden{' '}
                <a href={`mailto:${MAIL}?subject=Hesap%20Silme%20Talebi`} className="text-accent-300 hover:underline">{MAIL}</a>{' '}
                adresine yazarak silme talebi gönderebilirsin.
              </p>
            </div>
          )}
        </section>

        <p className="text-xs text-slate-500 text-center pb-4">
          Ayrıntılar için{' '}
          <Link to="/gizlilik" className="text-accent-300 hover:underline">Gizlilik Politikası ve KVKK Aydınlatma Metni</Link>{' '}
          ile{' '}
          <Link to="/kullanim-kosullari" className="text-accent-300 hover:underline">Kullanım Koşulları</Link>
          &apos;na bak.
        </p>
      </div>
    </>
  )
}
