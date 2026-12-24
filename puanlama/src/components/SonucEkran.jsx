import { useEffect, useRef, useState } from 'react'
import dogmLogo from '../assets/DOGM_Logo.png'
import gaziantepLogo from '../assets/gaziantep_logo.png'
import kuranGorseli from '../assets/Kuran.webp'
import { OKUL_LOGOLARI } from '../lib/okulLogolari'
import '@fontsource/playfair-display/900-italic.css'
import '@fontsource/great-vibes/400.css'
import { DERECE_SAHNE, HOS_TEKRAR_MS, adParcala, boyutSinifi, okulBul } from '../lib/sonuclar'
import './sonucEkran.css'

// Konfeti: aktif olunca 9 sn yağar, anahtar değişince yeniden başlar.
function Konfeti({ aktif, anahtar }) {
  const tuval = useRef(null)
  useEffect(() => {
    const c = tuval.current
    if (!c) return undefined
    const x = c.getContext('2d')
    c.width = window.innerWidth
    c.height = window.innerHeight
    x.clearRect(0, 0, c.width, c.height)
    if (!aktif) return undefined
    const renk = ['#f4c542', '#ffffff', '#e8574a', '#4bc3a0', '#6aa9ff']
    const p = Array.from({ length: 220 }, (_, i) => ({
      x: Math.random() * c.width, y: -Math.random() * c.height,
      v: 2 + Math.random() * 4, s: 6 + Math.random() * 8, a: Math.random() * 6, r: renk[i % renk.length],
    }))
    const bas = performance.now()
    let anim
    const kare = (t) => {
      x.clearRect(0, 0, c.width, c.height)
      if (t - bas > 9000) return
      for (const q of p) {
        q.y += q.v
        q.a += 0.08
        q.x += Math.sin(q.a) * 1.5
        x.fillStyle = q.r
        x.fillRect(q.x, q.y, q.s, q.s * Math.abs(Math.cos(q.a)))
      }
      anim = requestAnimationFrame(kare)
    }
    anim = requestAnimationFrame(kare)
    return () => cancelAnimationFrame(anim)
  }, [aktif, anahtar])
  return <canvas ref={tuval} className="sn-konfeti" />
}

// Koordinatör okul satırı: logo (açık zeminli yumuşak kutuda), "Koordinatör Okul" ve okul adı.
function OkulAlt({ okul, kucuk = false }) {
  return (
    <div className={`sn-okulalt${kucuk ? ' sn-okulalt-kucuk' : ''}`}>
      <div className="sn-okul-logo">
        <img src={OKUL_LOGOLARI[okul.id]} alt="" />
      </div>
      <div className="sn-okul-metin">
        <div className="sn-okul-etiket">Koordinatör Okul</div>
        <div className={`sn-okul-ad ${boyutSinifi(okul.ad, [34, 50, 80])}`}>{okul.ad}</div>
      </div>
    </div>
  )
}

// Ad "Hafız" ile başlıyorsa unvan, ismin hemen üstünde süslü altın el yazısıyla ortalanır; başlamıyorsa düz metin (boşluk kalmaz).
function AdMetni({ ad }) {
  const p = adParcala(ad)
  if (!p.unvan) return ad
  return (
    <>
      <span className="sn-unvan"><span className="sn-unvan-yazi" data-yazi={p.unvan}>{p.unvan}</span></span>
      <span className="sn-isim-yazi">{p.isim}</span>
    </>
  )
}

// Sahne ekranı. durum: wc_sahne_durum() sonucu ({ surum, vurgulu, yarisma_adi, alt_satir, ekran }).
// bekliyor: "Ve birinci…" bekleme anı. key={surum} ile her yeni adımda animasyonlar baştan oynar;
// aynı sürümde içerik değişirse (isim düzeltmesi) yalnızca metin güncellenir.
export default function SonucEkran({ durum, bekliyor = false, fareGizli = false, children }) {
  const vurgulu = durum?.vurgulu ?? ''
  const yarisma = durum?.yarisma_adi ?? ''
  const alt = durum?.alt_satir ?? ''
  const e = durum?.ekran ?? { tur: 'bekle' }
  const okul = durum?.okul ? okulBul(durum.okul) : null // seçilmediyse sahnede okul alanı hiç görünmez
  const bekleEkrani = e.tur === 'bekle'

  // "Hoş Geldiniz" giriş animasyonu HOS_TEKRAR_MS'de bir yeniden oynar: yalnızca o öğenin key'i değişir (yalnızca o yeniden
  // oluşur). Durum sorgusu (saniyede bir) aynı durumu getirdiğinde bu bileşen hiç yeniden çizilmez; diğer öğeler yerinde kalır.
  const [hosTur, setHosTur] = useState(0)
  useEffect(() => {
    if (!bekleEkrani) return undefined
    const t = setInterval(() => setHosTur((n) => n + 1), HOS_TEKRAR_MS)
    return () => clearInterval(t)
  }, [bekleEkrani, durum?.surum])

  // Vurgulu başlık (altın, süslü): her ekranda logoların arasındaki üst bantta. Boşsa hiç yer ayrılmaz (bant mutlak konumlu).
  const vurguluYazi = vurgulu ? (
    <div className={`sn-vurgulu sn-sakin sn-display sn-altin ${bekleEkrani ? 'sn-bekle-boy' : 'sn-kisa-boy'} ${boyutSinifi(vurgulu, [12, 18, 28])}`}>
      {vurgulu}
    </div>
  ) : null
  // Bekleme ekranında üst bantta (mutlak konum); sonuç ekranlarında yarışma adının hemen üstünde, onunla tek grup (akışta).
  const vurguluBant = bekleEkrani && vurguluYazi ? <div className="sn-ustkap">{vurguluYazi}</div> : null
  // Sonuç ekranlarında alt satır da gruptadır: vurgulu başlık, yarışma adı, alt satır (alt satır boşsa görünmez).
  const altOge = alt ? <div className={`sn-alt ${boyutSinifi(alt, [34, 56, 90])}`}>{alt}</div> : null
  const grupla = (yarismaOgesi) =>
    vurguluYazi || yarismaOgesi || altOge ? (
      <div className="sn-grup">
        {vurguluYazi}
        {yarismaOgesi}
        {altOge}
      </div>
    ) : null
  const kisiAd = (k) => (k?.isim ? k.isim : '—')
  const yarismaSinifi = boyutSinifi(yarisma, [34, 56, 90])
  const ustYarisma = yarisma ? <div className={`sn-ust ${boyutSinifi(yarisma, [40, 64, 100])}`}>{yarisma}</div> : null

  let govde
  if (e.tur === 'baslik') {
    govde = (
      <>
        {grupla(yarisma ? <div className={`sn-yarisma sn-buyuk ${yarismaSinifi}`}>{yarisma}</div> : null)}
        <div className="sn-derece">Sonuçlar</div>
        {okul && <OkulAlt okul={okul} kucuk />}
      </>
    )
  } else if (e.tur === 'kisi' && e.sira === 1 && bekliyor) {
    govde = (
      <>
        {grupla(ustYarisma)}
        <div className="sn-bekle">Ve birinci…</div>
      </>
    )
  } else if (e.tur === 'kisi') {
    govde = (
      <>
        {grupla(ustYarisma)}
        <div className={`sn-madalya sn-d${e.sira}`}>{e.sira}</div>
        <div className="sn-derece">{DERECE_SAHNE[e.sira - 1]}</div>
        <div className={`sn-isim ${boyutSinifi(e.kisi?.isim, [20, 30, 46])}`}><AdMetni ad={kisiAd(e.kisi)} /></div>
        <div className={`sn-okul ${boyutSinifi(e.kisi?.okul, [36, 56, 84])}`}>{e.kisi?.okul ?? ''}</div>
      </>
    )
  } else if (e.tur === 'okuma') {
    // Okuyan yarışmacı: yalnızca ad (sunucu okul adını göndermez). Ses, konfeti ve hareket yok; yalnızca yumuşak belirme.
    govde = (
      <>
        {grupla(yarisma ? <div className={`sn-yarisma ${yarismaSinifi}`}>{yarisma}</div> : null)}
        <div className="sn-okuyan">
          <div className="sn-okuyan-etiket">Okuyan</div>
          <div className={`sn-okuyan-ad ${boyutSinifi(e.ad, [18, 28, 44])}`}><AdMetni ad={e.ad ?? ''} /></div>
        </div>
      </>
    )
  } else if (e.tur === 'kursu') {
    const sutun = (sira, boy, gecikme) => {
      const k = e.kisiler?.[sira - 1]
      return (
        <div className={`sn-basamak sn-d${sira}`} style={{ animationDelay: `${gecikme}s` }}>
          <div className={`sn-ad ${boyutSinifi(k?.isim, [16, 28, 44])}`}><AdMetni ad={kisiAd(k)} /></div>
          <div className={`sn-ok ${boyutSinifi(k?.okul, [30, 50, 80])}`}>{k?.okul ?? ''}</div>
          <div className="sn-blok" style={{ height: `${boy}vh` }}>{sira}</div>
        </div>
      )
    }
    govde = (
      <>
        {grupla(ustYarisma)}
        <div className="sn-tebrik sn-display">
          <span className="sn-altin">Tebrikler</span>
        </div>
        <div className="sn-kursu">
          {sutun(2, 14, 0.3)}
          {sutun(1, 21, 0.6)}
          {sutun(3, 9, 0)}
        </div>
      </>
    )
  } else {
    // Bekleme ekranı, yukarıdan aşağıya: vurgulu başlık (üst bant), yarışma adı, alt satır, Hoş Geldiniz (ortada, iri ve kalın),
    // Kur'an görseli, koordinatör okul. Hareket yalnızca "Hoş Geldiniz"de belirgindir. Kur'an görseli kırpılmaz, oynamaz,
    // üstüne hiçbir şey binmez.
    govde = (
      <>
        {yarisma && <div className={`sn-yarisma ${yarismaSinifi}`}>{yarisma}</div>}
        {alt && <div className={`sn-alt ${boyutSinifi(alt, [34, 56, 90])}`}>{alt}</div>}
        <div className="sn-hos" key={hosTur}>
          <span className="sn-altin sn-hos-altin">Hoş Geldiniz</span>
        </div>
        <img className="sn-kuran" src={kuranGorseli} alt="" />
        {okul && <OkulAlt okul={okul} />}
      </>
    )
  }
  const konfeti = e.tur === 'kursu' || (e.tur === 'kisi' && e.sira === 1 && !bekliyor)
  return (
    <div className={`sn${fareGizli ? ' sn-gizli-fare' : ''}`}>
      <Konfeti aktif={konfeti} anahtar={durum?.surum} />
      <div className="sn-logo sn-logo-sol">
        <img src={dogmLogo} alt="Din Öğretimi Genel Müdürlüğü" />
      </div>
      <div className="sn-logo sn-logo-sag">
        <img src={gaziantepLogo} alt="Gaziantep Valiliği" />
      </div>
      <div className={`sn-icerik ${bekleEkrani ? 'sn-bekle-duzen' : 'sn-sonuc-duzen'}${e.tur === 'baslik' ? ' sn-baslik-duzen' : ''}${e.tur === 'okuma' ? ' sn-okuma-duzen' : ''}`} key={`${durum?.surum}-${bekliyor ? 'b' : 'a'}`}>
        {vurguluBant}
        {govde}
      </div>
      {children}
    </div>
  )
}
