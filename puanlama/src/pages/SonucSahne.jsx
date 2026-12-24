import { useCallback, useEffect, useRef, useState } from 'react'
import SonucEkran from '../components/SonucEkran'
import { sahneDurum } from '../lib/sonucVeri'
import { ayniDurumMu, canliGecisMi } from '../lib/sonuclar'
import { davulCal, davulDurdur, sesAcikMi, sesiAc } from '../lib/sonucSes'

const ANAHTAR = 'wcSahneSon2' // son görülen ekran: yalnızca açıklanmış içerik tutulur
const ARALIK_MS = 1000
const BEKLEME_MS = 2200 // "Ve birinci…" süresi (davulun uzunluğuyla aynı)

function onbellekOku() {
  try {
    const d = JSON.parse(localStorage.getItem(ANAHTAR))
    return d && typeof d.surum === 'number' && d.ekran && 'vurgulu' in d ? d : null
  } catch {
    return null
  }
}

// Sahne: yalnızca gösterim. Giriş yok. Sunucuya saniyede bir "şu an ekranda ne var" diye sorar (wc_sahne_durum).
// Bağlantı koparsa hiçbir şey değişmez: son ekran durur, hata ya da boş ekran çıkmaz.
export default function SonucSahne() {
  const [durum, setDurum] = useState(onbellekOku)
  const [bekliyor, setBekliyor] = useState(false)
  const [sesAcik, setSesAcik] = useState(false)
  const [tamEkran, setTamEkran] = useState(false)
  const sonRef = useRef(null) // bu sayfanın bu oturumda gördüğü son durum (canlı geçişi ayırt etmek için)
  const zamanlayici = useRef(null)

  useEffect(() => {
    document.title = 'Sahne'
    let bitti = false
    let dongu = null
    let calisiyor = false

    const isle = (yeni) => {
      const onceki = sonRef.current
      sonRef.current = yeni
      if (onceki && onceki.surum === yeni.surum) {
        setDurum((d) => (ayniDurumMu(d, yeni) ? d : yeni)) // aynı adımda içerik düzeltmesi: animasyon yeniden başlamaz
      } else {
        clearTimeout(zamanlayici.current)
        if (canliGecisMi(onceki, yeni)) {
          setBekliyor(true)
          davulCal()
          zamanlayici.current = setTimeout(() => setBekliyor(false), BEKLEME_MS)
        } else {
          setBekliyor(false)
          davulDurdur()
        }
        setDurum(yeni)
      }
      try {
        localStorage.setItem(ANAHTAR, JSON.stringify(yeni))
      } catch {
        /* yoksay */
      }
    }

    const sor = async () => {
      if (calisiyor) return
      calisiyor = true
      try {
        const r = await sahneDurum()
        const d = r.ok ? r.data : null
        if (!bitti && d && typeof d.surum === 'number' && d.ekran) isle(d)
        // hata: sessizce geç; son ekran durur
      } finally {
        calisiyor = false
      }
    }
    const planla = () => {
      dongu = setTimeout(async () => {
        await sor()
        if (!bitti) planla()
      }, ARALIK_MS)
    }
    sor()
    planla()
    const hemen = () => sor()
    window.addEventListener('online', hemen)
    document.addEventListener('visibilitychange', hemen)
    return () => {
      bitti = true
      clearTimeout(dongu)
      clearTimeout(zamanlayici.current)
      davulDurdur()
      window.removeEventListener('online', hemen)
      document.removeEventListener('visibilitychange', hemen)
    }
  }, [])

  useEffect(() => {
    const degisti = () => setTamEkran(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', degisti)
    return () => document.removeEventListener('fullscreenchange', degisti)
  }, [])

  const sesVeTamEkran = useCallback(async () => {
    await sesiAc()
    setSesAcik(sesAcikMi())
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.().catch(() => {})
    try {
      await navigator.wakeLock?.request('screen') // perde kararmasın
    } catch {
      /* yoksay */
    }
  }, [])

  useEffect(() => {
    const tus = (e) => {
      if (e.key.toLowerCase() === 'f') sesVeTamEkran()
    }
    window.addEventListener('keydown', tus)
    return () => window.removeEventListener('keydown', tus)
  }, [sesVeTamEkran])

  const hazir = sesAcik && tamEkran
  return (
    <SonucEkran durum={durum} bekliyor={bekliyor} fareGizli={hazir}>
      {!hazir && (
        <button
          type="button"
          onClick={sesVeTamEkran}
          style={{
            position: 'absolute', left: '3vw', bottom: '3.4vh', zIndex: 60,
            padding: '1.1vh 1.6vw', fontSize: 'min(1.5vw, 2.6vh)', fontWeight: 700, borderRadius: '.8vw', cursor: 'pointer',
            background: '#f4c542', color: '#2a2105', border: 'none', opacity: 0.92,
          }}
        >
          Sesi aç ve tam ekran
        </button>
      )}
    </SonucEkran>
  )
}
