import { useEffect, useRef } from 'react'
import { DERECE, YARISMALAR } from '../lib/sonuclar'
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

// Sahne ekranı. durum: wc_sahne_durum() sonucu ({ surum, kurum, ekran }). bekliyor: "Ve birinci…" bekleme anı.
// key={surum} ile her yeni adımda animasyonlar baştan oynar; aynı sürümde içerik değişirse (isim düzeltmesi) yalnızca metin güncellenir.
export default function SonucEkran({ durum, bekliyor = false, fareGizli = false, children }) {
  const kurum = durum?.kurum ?? ''
  const e = durum?.ekran ?? { tur: 'bekle' }
  const ad = YARISMALAR[(e.yarisma ?? 1) - 1] ?? ''
  const kisiAd = (k) => (k?.isim ? k.isim : '—')
  let govde
  if (e.tur === 'baslik') {
    govde = (
      <>
        <div className="sn-ust">{kurum}</div>
        <div className="sn-baslik">{ad}</div>
        <div className="sn-derece">Sonuçlar</div>
      </>
    )
  } else if (e.tur === 'kisi' && e.sira === 1 && bekliyor) {
    govde = (
      <>
        <div className="sn-ust">{ad}</div>
        <div className="sn-bekle">Ve birinci…</div>
      </>
    )
  } else if (e.tur === 'kisi') {
    govde = (
      <>
        <div className="sn-ust">{ad}</div>
        <div className={`sn-madalya sn-d${e.sira}`}>{e.sira}</div>
        <div className="sn-derece">{DERECE[e.sira - 1]}</div>
        <div className="sn-isim">{kisiAd(e.kisi)}</div>
        <div className="sn-okul">{e.kisi?.okul ?? ''}</div>
      </>
    )
  } else if (e.tur === 'kursu') {
    const sutun = (sira, boy, gecikme) => {
      const k = e.kisiler?.[sira - 1]
      return (
        <div className={`sn-basamak sn-d${sira}`} style={{ animationDelay: `${gecikme}s` }}>
          <div className="sn-ad">{kisiAd(k)}</div>
          <div className="sn-ok">{k?.okul ?? ''}</div>
          <div className="sn-blok" style={{ height: `${boy}vh` }}>{sira}</div>
        </div>
      )
    }
    govde = (
      <>
        <div className="sn-ust">{ad}</div>
        <div className="sn-baslik">Tebrikler</div>
        <div className="sn-kursu">
          {sutun(2, 22, 0.3)}
          {sutun(1, 32, 0.6)}
          {sutun(3, 15, 0)}
        </div>
      </>
    )
  } else {
    govde = (
      <>
        <div className="sn-ust">{kurum}</div>
        <div className="sn-baslik">Genç Sada Yarışmaları</div>
        <div className="sn-derece">Ödül Sıralaması</div>
      </>
    )
  }
  const konfeti = e.tur === 'kursu' || (e.tur === 'kisi' && e.sira === 1 && !bekliyor)
  return (
    <div className={`sn${fareGizli ? ' sn-gizli-fare' : ''}`}>
      <Konfeti aktif={konfeti} anahtar={durum?.surum} />
      <div className="sn-icerik" key={`${durum?.surum}-${bekliyor ? 'b' : 'a'}`}>
        {govde}
      </div>
      {children}
    </div>
  )
}
