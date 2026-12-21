import { lazy, Suspense } from 'react'
import { Link } from 'react-router-dom'
import { ListTodo, LineChart, CalendarRange, BookMarked, NotebookPen, LayoutDashboard } from 'lucide-react'
import BackgroundScene from '../components/three/LazyBackgroundScene'

// IE-045: alt sayfalar ve PushOptIn yalnız gerektiğinde yüklenen parçalar (default export).
const PushOptIn = lazy(() => import('../components/PushOptIn'))
const Konular = lazy(() => import('./Konular'))
const Deneme = lazy(() => import('./Deneme'))
const Planim = lazy(() => import('./Planim'))
const Ozetler = lazy(() => import('./Ozetler'))
const Notlar = lazy(() => import('./Notlar'))
const Pano = lazy(() => import('./Pano'))

// Çalışma merkezi: Konular + Deneme + Özetler tek "Çalışma" sekmesi altında (nav ferah).
// Her biri kendi rotasını korur (/konular, /deneme, /ozetler) → SEO/prerender değişmez;
// sekmeler o rotalara Link. Yeni retention özellikleri de buraya segment olarak eklenir.
// h1/alt: prerender edilen sayfa başlığıyla UYUMLU olsun (SEO — anahtar kelime eşleşir).
const TABS = [
  { key: 'konular', label: 'Konular', to: '/konular', Icon: ListTodo, renk: 'text-emerald-300', h1: 'Konu Takibi', alt: 'Sınavının tüm konularını çalıştıkça işaretle — ilerlemeni gör.' },
  { key: 'deneme', label: 'Çalışmalarım', to: '/deneme', Icon: LineChart, renk: 'text-accent-300', h1: 'Çalışmalarım', alt: 'Denemelerini ve konu konu çözdüğün soruları kaydet — AI Koç ikisini de okur.' },
  { key: 'planim', label: 'Planım', to: '/planim', Icon: CalendarRange, renk: 'text-teal-300', h1: 'Planım', alt: 'Haftanı planla, günlük görevlerini bitir — AI geri kalınca planı yeniden düzenler.' },
  { key: 'ozetler', label: 'Özetler', to: '/ozetler', Icon: BookMarked, renk: 'text-amber-300', h1: 'Formül Özetleri', alt: 'Sık kullanılan formülleri hızlıca gözden geçir.' },
  { key: 'notlar', label: 'Notlar', to: '/notlar', Icon: NotebookPen, renk: 'text-rose-300', h1: 'Notlarım', alt: 'Yapacaklarını ve aklındakileri not et — işaretleyerek takip et.' },
  { key: 'pano', label: 'Pano', to: '/pano', Icon: LayoutDashboard, renk: 'text-sky-300', h1: 'Çalışma Panom', alt: 'Pomodoro ile çalış, ilerlemeni ve rozetlerini gör.' },
]

export default function Calisma({ tab = 'konular' }) {
  const active = TABS.some((t) => t.key === tab) ? tab : 'konular'
  const meta = TABS.find((t) => t.key === active)
  return (
    <>
      <BackgroundScene />
      <div className="space-y-4 mb-5">
        <div className="text-center">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-display font-bold text-white mb-1 flex items-center justify-center gap-2">
            {meta && (() => { const M = meta.Icon; return <M className={meta.renk} /> })()} {meta?.h1}
          </h1>
          <p className="text-slate-400 text-sm">{meta!.alt}</p>
        </div>
        <div className="flex justify-center">
          <div className="inline-flex gap-1 p-1 rounded-xl bg-white/5 border border-white/10 max-w-full overflow-x-auto no-scrollbar">
            {TABS.map((t) => {
              const on = active === t.key
              return (
                <Link key={t.key} to={t.to}
                  className={`shrink-0 px-3.5 py-2 rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 transition ${
                    on ? 'bg-gradient-to-r from-brand-500 to-accent-500 text-white' : 'text-slate-300 hover:text-white'
                  }`}>
                  <t.Icon size={15} /> {t.label}
                </Link>
              )
            })}
          </div>
        </div>
        <Suspense fallback={null}><PushOptIn /></Suspense>
      </div>
      <Suspense fallback={null}>
        {active === 'konular' && <Konular embedded />}
        {active === 'deneme' && <Deneme embedded />}
        {active === 'planim' && <Planim embedded />}
        {active === 'ozetler' && <Ozetler embedded />}
        {active === 'notlar' && <Notlar embedded />}
        {active === 'pano' && <Pano embedded />}
      </Suspense>
    </>
  )
}