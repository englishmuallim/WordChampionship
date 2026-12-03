import { useEffect, useMemo, useRef, useState } from 'react'
import { kodCozucuOlustur } from '../lib/kameraCoz'
import {
  KAMERA_ARALIK_MS,
  KAMERA_CERCEVE_EN_BOY,
  KAMERA_CERCEVE_GENISLIK_ORANI,
  KAMERA_KIRPMA_EN_FAZLA,
  ciftOkumaKoruyucu,
  kameraGuvenliMi,
  kameraHataMesaji,
  kameraKisitlari,
  kameraKodu,
  kirpmaBolgesi,
  merkezdeMi,
} from '../lib/kermes'

const KAMERA_ANAHTARI = 'kermes.kamera'

// Aynı anda tek kamera akışı: yeni akış açılmadan önce varsa eskisi durdurulur.
let aktifAkis = null
function akisiDurdur(akis) {
  akis?.getTracks().forEach((t) => t.stop())
  if (aktifAkis === akis) aktifAkis = null
}

// Kamera ile barkod okur (yalnızca CODE_128). Açıkken sürekli okur; her okumadan sonra kapanmaz.
// OKUMA YALNIZCA ÇERÇEVENİN İÇİNDEKİ BÖLGEDE yapılır: her denemede video karesinin yalnızca çerçeveye karşılık gelen
// kısmı (kameranın GERÇEK çözünürlüğünde) bir canvas'a kopyalanır ve ZXing'e yalnızca o canvas verilir.
// Çerçevenin dışındaki barkod ZXing'e hiç ulaşmaz.
// onKod(kod): geçerli (8 hane + Luhn) ve son 3 sn içinde işlenmemiş kod. Geçersiz/yanlış okumalar sessizce yok sayılır.
// kapat(): sekme gizlenince ya da kullanıcı kapatınca üst bileşene bildirilir (medya izleri durdurulur).
export default function KameraOkuyucu({ onKod, kapat }) {
  const video = useRef(null)
  const tuval = useRef(null) // kırpılan bölgenin çizildiği, ekranda gösterilmeyen canvas
  const donmusTuval = useRef(null) // dikey barkod denemesi için 90° döndürülmüş kopya (ekranda gösterilmez)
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
    let zamanlayici = null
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

        const cozucu = kodCozucuOlustur()
        let kare = 0
        for (let i = 0; i < 20 && !video.current; i++) await new Promise((r) => setTimeout(r, 50)) // <video> ilk çizimde hazır olsun
        const v = video.current
        if (!v) throw new Error('video yok')
        v.srcObject = akis
        await v.play()
        if (iptal) return akisiDurdur(akis)
        setHazir(true)

        // Yaklaşık 10 deneme / sn (pil ve ısınma için)
        const dene = () => {
          if (iptal) return
          try {
            if (document.visibilityState === 'visible' && v.readyState >= 2) {
              const kutu = v.getBoundingClientRect()
              const b = kirpmaBolgesi({ videoW: v.videoWidth, videoH: v.videoHeight, kutuW: kutu.width, kutuH: kutu.height })
              if (b) {
                const tuvalEl = tuval.current
                const kucult = Math.min(1, KAMERA_KIRPMA_EN_FAZLA / b.sw)
                tuvalEl.width = Math.max(1, Math.round(b.sw * kucult))
                tuvalEl.height = Math.max(1, Math.round(b.sh * kucult))
                // kırpma gerçek video pikselleri üzerinden (ekrandaki küçültülmüş boyuttan değil)
                tuvalEl.getContext('2d', { willReadFrequently: true }).drawImage(v, b.sx, b.sy, b.sw, b.sh, 0, 0, tuvalEl.width, tuvalEl.height)
                // Yatay (0° ve 180°) her karede; dikey (90°/270°) için 90° döndürülmüş deneme her ikinci karede (pil/ısınma)
                const okunan = cozucu(tuvalEl, donmusTuval.current, kare++ % 2 === 1)
                // İkinci emniyet: barkod, kırpılan bölgenin ortadaki %50'sinde değilse (komşu fiş) hiçbir şey yapılmaz.
                // Konum bilgisi yoksa da okuma sessizce yok sayılır.
                // Noktalar, okumanın yapıldığı canvas'a göre (dikeyde döndürülmüş canvas) hesaplanır.
                const merkezde = okunan && merkezdeMi(okunan.sonuc.getResultPoints(), okunan.tuval.width, okunan.tuval.height)
                const kod = merkezde ? kameraKodu(okunan.sonuc.getText()) : null
                // yanlış okuma: sessizce yok say; 3 sn içinde aynı kod: yok say
                if (kod && koruyucu.gec(kod, Date.now())) {
                  setYesil(true)
                  setTimeout(() => setYesil(false), 450)
                  onKodRef.current(kod)
                }
              }
            }
          } catch {
            /* bu karede barkod yok (NotFound/Checksum/Format): normal, sessizce geç */
          }
          zamanlayici = setTimeout(dene, KAMERA_ARALIK_MS)
        }
        zamanlayici = setTimeout(dene, KAMERA_ARALIK_MS)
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
      clearTimeout(zamanlayici)
      akisiDurdur(akis) // tüm medya izlerini durdur: kamera ışığı söner
      if (video.current) video.current.srcObject = null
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
        <div className="relative mx-auto w-full overflow-hidden rounded-xl bg-black" style={{ maxWidth: 640, maxHeight: 320, aspectRatio: '16 / 9' }}>
          <video ref={video} playsInline muted autoPlay className="absolute inset-0 h-full w-full object-cover" />
          {/* Okuma çerçevesi: yalnızca bunun İÇİ okunur (kirpmaBolgesi ile aynı sabitler). Dışı karartılır. */}
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-lg border-4 transition-colors duration-150 ${
              yesil ? 'border-green-400 bg-green-400/25' : 'border-white/90'
            }`}
            style={{
              width: `${KAMERA_CERCEVE_GENISLIK_ORANI * 100}%`,
              aspectRatio: `${KAMERA_CERCEVE_EN_BOY} / 1`,
              boxShadow: '0 0 0 9999px rgba(0,0,0,0.55)',
            }}
          />
          <canvas ref={tuval} className="hidden" />
          <canvas ref={donmusTuval} className="hidden" />
          {!hazir && <p className="absolute inset-0 flex items-center justify-center bg-black/60 text-white text-lg">Kamera açılıyor…</p>}
          {hazir && <p className="absolute bottom-1 left-0 right-0 text-center text-xs text-white/80">Barkodu çerçevenin içine alın</p>}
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
