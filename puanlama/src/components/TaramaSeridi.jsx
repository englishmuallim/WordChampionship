// Okutma sonucu şeridi (sayfa içi; MODAL DEĞİL). tur: 'ok' | 'uyari' | 'hata' | 'bilgi'.
const RENK = {
  ok: 'bg-green-600 text-white border-green-300',
  uyari: 'bg-amber-400 text-black border-amber-200',
  hata: 'bg-red-600 text-white border-red-300',
  bilgi: 'bg-sky-700 text-white border-sky-300',
}

export default function TaramaSeridi({ serit }) {
  if (!serit) {
    return (
      <div className="rounded-2xl border-4 border-dashed border-gray-600 p-6 text-center text-xl md:text-2xl text-gray-500 min-h-32 flex items-center justify-center">
        Fiş okutun
      </div>
    )
  }
  return (
    <div
      role={serit.tur === 'hata' ? 'alert' : 'status'}
      aria-live={serit.tur === 'hata' ? 'assertive' : 'polite'}
      className={`rounded-2xl border-4 p-5 md:p-6 text-center min-h-32 flex flex-col items-center justify-center gap-1 ${RENK[serit.tur] ?? RENK.bilgi}`}
    >
      <p className="text-3xl md:text-5xl font-extrabold leading-tight break-words">{serit.baslik}</p>
      {serit.ayrinti && <p className="text-lg md:text-2xl font-semibold">{serit.ayrinti}</p>}
      {serit.ek && <p className="text-base md:text-lg font-semibold underline">{serit.ek}</p>}
      {serit.kod && <p className="font-mono text-lg md:text-xl opacity-90 tracking-widest">{serit.kod}</p>}
    </div>
  )
}
