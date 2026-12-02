import { useEffect, useMemo, useRef, useState } from 'react'
import { BrowserMultiFormatReader } from '@zxing/browser'
import { BarcodeFormat, DecodeHintType } from '@zxing/library'
import {
  KAMERA_ARALIK_MS,
  ciftOkumaKoruyucu,
  kameraGuvenliMi,
  kameraHataMesaji,
  kameraKisitlari,
  kameraKodu,
} from '../lib/kermes'

const KAMERA_ANAHTARI = 'kermes.kamera'

// Aynı anda tek kamera akışı: yeni akış açılmadan önce varsa eskisi durdurulur.
let aktifAkis = null
function akisiDurdur(akis) {
  akis?.getTracks().forEach((t) => t.stop())
  if (aktifAkis === akis) aktifAkis = null
}

// Kamera ile barkod okur (yalnızca CODE_128). Açıkken sürekli okur; her okumadan sonra kapanmaz.
// onKod(kod): geçerli (8 hane + Luhn) ve son 3 sn içinde işlenmemiş kod. Geçersiz/yanlış okumalar sessizce yok sayılır.
// kapat(): sekme gizlenince ya da kullanıcı kapatınca üst bileşene bildirilir (medya izleri durdurulur).
export default function KameraOkuyucu({ onKod, kapat }) {
  const video = useRef(null)
  const iz = useRef(null)
  const onKodRef = useRef(onKod)
  const koruyucu = useMemo(() => ciftOkumaKoruyucu(), [])
  const [hata, setHata] = useState('')
  const [hazir, setHazir] = useState(false)
  const [kameralar, setKameralar] = useState([])
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem(KAMERA_ANAHTARI) ?? '')
  const [fener, setFener] = useState({ var: false, acik: false })
  const [yesil, setYesil] = useState(false)
  const [yeniden, setYeniden] = useState(0)

  useEffect(() => {
    onKodRef.current = onKod
  })

  // Sekme gizlenince kamerayı kapat (kamera ışığı sönsün)
  useEffect(() => {
    const gizlendi = () => {
      if (document.visibilityState === 'hidden') kapat()
    }
    document.addEventListener('visibilitychange', gizlendi)
    window.addEventListener('pagehide', kapat)
    return () => {
      document.removeEventListener('visibilitychange', gizlendi)
      window.removeEventListener('pagehide', kapat)
    }
  }, [kapat])

  useEffect(() => {
    let iptal = false
    let akis = null
    let kontrol = null
    setHata('')
    setHazir(false)
    setFener({ var: false, acik: false })

    async function baslat() {
      const guvenli = kameraGuvenliMi({ isSecureContext: window.isSecureContext, hostname: window.location.hostname })
      const mediaDevicesVar = Boolean(navigator.mediaDevices?.getUserMedia)
      if (!guvenli || !mediaDevicesVar) return setHata(kameraHataMesaji(null, { guvenli, mediaDevicesVar }))
      try {
        if (aktifAkis) akisiDurdur(aktifAkis)
        akis = await navigator.mediaDevices.getUserMedia(kameraKisitlari(deviceId))
        if (iptal) return akisiDurdur(akis)
        aktifAkis = akis
        const parca = akis.getVideoTracks()[0]
        iz.current = parca
        // İzin verildikten sonra kamera adları görünür
        const liste = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput')
        if (iptal) return
        setKameralar(liste)
        setFener({ var: Boolean(parca.getCapabilities?.().torch), acik: false })

        const ipuclari = new Map([
          [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]],
          [DecodeHintType.TRY_HARDER, true],
        ])
        // Yaklaşık 10 çözümleme denemesi / sn (pil ve ısınma için)
        const okuyucu = new BrowserMultiFormatReader(ipuclari, { delayBetweenScanAttempts: KAMERA_ARALIK_MS, delayBetweenScanSuccess: 0 })
        kontrol = await okuyucu.decodeFromStream(akis, video.current, (sonuc) => {
          if (!sonuc) return
          const kod = kameraKodu(sonuc.getText())
          if (!kod) return // yanlış okuma: sessizce yok say
          if (!koruyucu.gec(kod, Date.now())) return // 3 sn içinde aynı kod: yok say
          setYesil(true)
          setTimeout(() => setYesil(false), 450)
          onKodRef.current(kod)
        })
        if (iptal) {
          kontrol.stop()
          return akisiDurdur(akis)
        }
        setHazir(true)
      } catch (e) {
        akisiDurdur(akis)
        if (iptal) return
        // Kayıtlı kamera artık yoksa kayıtlıyı sil ve varsayılan kamerayla bir kez daha dene
        if (e?.name === 'OverconstrainedError' && deviceId) {
          localStorage.removeItem(KAMERA_ANAHTARI)
          return setDeviceId('')
        }
        setHata(kameraHataMesaji(e, { guvenli, mediaDevicesVar }))
      }
    }
    baslat()

    return () => {
      iptal = true
      try {
        kontrol?.stop()
      } catch {
        /* zaten durmuş */
      }
      akisiDurdur(akis) // tüm medya izlerini durdur: kamera ışığı söner
      iz.current = null
    }
  }, [deviceId, yeniden, koruyucu])

  async function kameraDegistir(yeni) {
    if (yeni) localStorage.setItem(KAMERA_ANAHTARI, yeni)
    else localStorage.removeItem(KAMERA_ANAHTARI)
    setDeviceId(yeni)
  }

  async function fenerDegistir() {
    const sonraki = !fener.acik
    try {
      await iz.current?.applyConstraints({ advanced: [{ torch: sonraki }] })
      setFener((f) => ({ ...f, acik: sonraki }))
    } catch {
      setHata('El feneri açılamadı.')
    }
  }

  function siradakiKamera() {
    if (kameralar.length < 2) return
    const simdiki = iz.current?.getSettings?.().deviceId
    const i = kameralar.findIndex((k) => k.deviceId === simdiki)
    kameraDegistir(kameralar[(i + 1) % kameralar.length].deviceId)
  }

  return (
    <div className="space-y-2">
      {hata ? (
        <div role="alert" className="rounded-xl border-4 border-amber-400 bg-amber-950/60 p-4 text-amber-200 text-lg font-semibold">
          <p>{hata}</p>
          <button type="button" onClick={() => setYeniden((n) => n + 1)} className="mt-3 rounded-lg bg-amber-400 px-4 py-3 font-bold text-black">
            Tekrar dene
          </button>
        </div>
      ) : (
        <div className="relative mx-auto w-full overflow-hidden rounded-xl bg-black" style={{ maxHeight: 320 }}>
          <video ref={video} playsInline muted autoPlay className="block w-full object-cover" style={{ height: 'min(320px, 60vw)', minHeight: 200 }} />
          {/* hedef çerçevesi: okumada kısa süre yeşil yanar */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-[8%] right-[8%] top-[28%] bottom-[28%] rounded-lg border-4 transition-colors duration-150 ${
              yesil ? 'border-green-400 bg-green-400/25' : 'border-white/80'
            }`}
          />
          {!hazir && <p className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-lg">Kamera açılıyor…</p>}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {kameralar.length > 1 && (
          <>
            <button type="button" onClick={siradakiKamera} className="rounded-lg border border-gray-500 bg-gray-700 px-4 py-3 font-bold text-white">
              Kamerayı değiştir
            </button>
            <select
              aria-label="Kamera seç"
              value={iz.current?.getSettings?.().deviceId ?? deviceId}
              onChange={(e) => kameraDegistir(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-gray-500 bg-gray-800 px-3 py-3 text-white"
            >
              {kameralar.map((k, i) => (
                <option key={k.deviceId} value={k.deviceId}>
                  {k.label || `Kamera ${i + 1}`}
                </option>
              ))}
            </select>
          </>
        )}
        {fener.var && (
          <button
            type="button"
            onClick={fenerDegistir}
            className={`rounded-lg border px-4 py-3 font-bold ${fener.acik ? 'border-yellow-300 bg-yellow-400 text-black' : 'border-gray-500 bg-gray-700 text-white'}`}
          >
            {fener.acik ? '🔦 Feneri kapat' : '🔦 El feneri'}
          </button>
        )}
      </div>
    </div>
  )
}
