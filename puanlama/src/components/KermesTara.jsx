import { lazy, Suspense, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
import { kaynakBelirle, kodIpucu } from '../lib/kermes'

// Kamera kütüphanesi yalnızca kamera açılınca yüklenir (diğer sayfalar ağırlaşmasın)
const KameraOkuyucu = lazy(() => import('./KameraOkuyucu'))

// Tarama girişi: USB okuyucu (klavye gibi yazıp Enter gönderir) ve elle yazma AYNI alandan.
// Sözleşme: onScan(kod, kaynak). kaynak: 'okuyucu' | 'elle' | 'kamera'. Kamera da aynı onScan'e 'kamera' ile bağlanır;
// sıra, şerit, ses ve liste mantığı üç kaynak için aynıdır.
// - Enter'da alan HEMEN temizlenir ve odak korunur; alan hiçbir zaman devre dışı kalmaz (sıradaki okutma beklemez).
// - Dokunmatik cihazda otomatik odak yoktur (ekran klavyesi açılmasın); masaüstünde odak sürekli korunur.
// ref.odakla(): sayfa, düğme/seçim sonrası odağı geri vermek için çağırır.
export default function KermesTara({ onScan, ref, etiket = 'Fiş numarası' }) {
  const girdi = useRef(null)
  const tuslar = useRef([])
  const [ipucu, setIpucu] = useState('')
  const [kameraAcik, setKameraAcik] = useState(false)
  const dokunmatik = useMemo(
    () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches),
    []
  )

  useImperativeHandle(ref, () => ({
    odakla: () => {
      if (!dokunmatik) girdi.current?.focus()
    },
  }))

  useEffect(() => {
    if (dokunmatik) return undefined
    girdi.current?.focus()
    // Odak bir düğmede/seçimde kalmışsa okuyucunun rakamları ve Enter'ı oraya gitmesin: ilk yazdırılabilir tuşta
    // odağı alana al (tuş alana yazılır). Açık SweetAlert2 penceresine ve başka yazı alanlarına karışmaz.
    function tusYakala(e) {
      if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return
      if (document.querySelector('.swal2-container')) return
      const hedef = e.target
      if (hedef === girdi.current || ['INPUT', 'TEXTAREA', 'SELECT'].includes(hedef?.tagName)) return
      girdi.current?.focus()
    }
    document.addEventListener('keydown', tusYakala, true)
    return () => document.removeEventListener('keydown', tusYakala, true)
  }, [dokunmatik])

  const kameraKapat = useCallback(() => setKameraAcik(false), [])

  function gonder(e) {
    e.preventDefault()
    const metin = girdi.current.value
    const kaynak = kaynakBelirle(tuslar.current)
    girdi.current.value = '' // hemen temizle: sonraki okutma beklemeden yazılabilir
    tuslar.current = []
    setIpucu('')
    if (!metin.trim()) return
    onScan(metin, kaynak)
    if (!dokunmatik) girdi.current.focus()
  }

  return (
    <div className="w-full space-y-3">
      <button
        type="button"
        onClick={() => {
          setKameraAcik((a) => !a)
          if (kameraAcik && !dokunmatik) girdi.current?.focus()
        }}
        className={`w-full h-14 md:h-12 rounded-xl text-xl md:text-lg font-bold border-2 ${
          kameraAcik ? 'bg-red-900/60 border-red-500 text-red-100' : 'bg-indigo-600 hover:bg-indigo-500 border-indigo-300 text-white'
        }`}
      >
        {kameraAcik ? '📷 Kamerayı kapat' : '📷 Kamerayı aç'}
      </button>
      {kameraAcik && (
        <Suspense fallback={<p className="text-gray-300">Kamera yükleniyor…</p>}>
          <KameraOkuyucu onKod={(kod) => onScan(kod, 'kamera')} kapat={kameraKapat} />
        </Suspense>
      )}
    <form onSubmit={gonder} className="w-full">
      <label className="block text-gray-300 text-sm font-bold mb-1" htmlFor="kermes-tara">
        {etiket}
      </label>
      <div className="flex gap-2">
        <input
          id="kermes-tara"
          ref={girdi}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          placeholder={dokunmatik ? 'Numarayı yaz' : 'Okutun ya da numarayı yazıp Enter'}
          className="flex-1 min-w-0 h-16 md:h-20 px-4 rounded-xl bg-gray-900 border-4 border-blue-500 text-white text-center text-3xl md:text-4xl font-mono tracking-widest focus:outline-none focus:border-blue-300"
          onKeyDown={(e) => {
            if (e.key.length === 1) tuslar.current.push(performance.now())
          }}
          onChange={(e) => {
            if (!e.target.value) tuslar.current = []
            setIpucu(kodIpucu(e.target.value))
          }}
          onBlur={() => {
            if (dokunmatik) return
            setTimeout(() => {
              if (document.activeElement === document.body) girdi.current?.focus()
            }, 0)
          }}
        />
        <button
          type="submit"
          className="h-16 md:h-20 px-5 md:px-8 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xl font-bold"
        >
          Ekle
        </button>
      </div>
      <p className={`mt-1 min-h-6 text-sm ${ipucu ? 'text-amber-400' : 'text-gray-500'}`}>{ipucu || ' '}</p>
    </form>
    </div>
  )
}
