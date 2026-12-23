import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ADIMLAR, DERECE, YARISMALAR, adimEtiketi, anahtar, bosDereceler, hedefAdim, listeAyristir, sonrakiEtiketi, tusKomutu,
} from '../lib/sonuclar'
import { sonucAdimGit, sonucIsimYaz, sonucKurumYaz, sonucOku, sonucTemizle } from '../lib/sonucVeri'
import { anaDugme, girdiSinifi, ikincilDugme, kart, tehlikeDugme } from '../lib/stil'

const LISTE_ANAHTARI = 'wcSonucListe' // yalnızca bu tarayıcıda tutulur; veritabanına yazılmaz
const KAYIT_GECIKME_MS = 600
const YOKLAMA_MS = 3000
const saat = (d) => d.toLocaleTimeString('tr-TR')

function bosKisiler() {
  const k = {}
  for (let y = 0; y < YARISMALAR.length; y++) for (let s = 1; s <= 3; s++) k[anahtar(y, s)] = { isim: '', okul: '' }
  return k
}

export default function SonucReji() {
  const [yuklendi, setYuklendi] = useState(false)
  const [yuklemeHata, setYuklemeHata] = useState('')
  const [kurum, setKurum] = useState('')
  const [kisiler, setKisiler] = useState(bosKisiler)
  const [adim, setAdim] = useState(-1)
  const [mesgul, setMesgul] = useState(false)
  const [hata, setHata] = useState('')
  const [baglanti, setBaglanti] = useState({ ok: true, son: null })
  const [kayit, setKayit] = useState({ durum: 'tamam', mesaj: '' })
  const [liste, setListe] = useState(() => {
    try {
      return localStorage.getItem(LISTE_ANAHTARI) ?? ''
    } catch {
      return ''
    }
  })
  const [temizOnay, setTemizOnay] = useState(false)

  const kilit = useRef(false) // İleri/Geri/Temizle isteği sürerken true (çift tıklamayı ve kısayolu engeller)
  const adimRef = useRef(-1)
  adimRef.current = adim
  const kirli = useRef(new Map()) // kaydedilmemiş isim alanları
  const kurumBekleyen = useRef(null) // kaydedilmemiş kurum yazısı
  const sira = useRef(Promise.resolve(true)) // kayıtlar sırayla yapılır
  const kayitZamani = useRef(null)
  const onayZamani = useRef(null)

  const hazirla = useCallback((d) => {
    const k = bosKisiler()
    for (const r of d.kisiler ?? []) k[anahtar(r.yarisma - 1, r.derece)] = { isim: r.isim ?? '', okul: r.okul ?? '' }
    setKisiler(k)
    setKurum(d.kurum ?? '')
    setAdim(d.adim)
  }, [])

  const yukle = useCallback(async () => {
    setYuklemeHata('')
    const r = await sonucOku()
    if (!r.ok) {
      setYuklemeHata(r.mesaj)
      return
    }
    hazirla(r.data)
    setBaglanti({ ok: true, son: new Date() })
    setYuklendi(true)
  }, [hazirla])

  useEffect(() => {
    yukle()
  }, [yukle])

  // Sunucudaki adımı düzenli sorar: hem bağlantı durumunu gösterir hem başka sekmede yapılan değişikliği yakalar.
  useEffect(() => {
    if (!yuklendi) return undefined
    let bitti = false
    const t = setInterval(async () => {
      if (kilit.current) return
      const r = await sonucOku()
      if (bitti) return
      if (r.ok) {
        setBaglanti({ ok: true, son: new Date() })
        if (!kilit.current) setAdim(r.data.adim)
      } else {
        setBaglanti((b) => ({ ...b, ok: false }))
      }
    }, YOKLAMA_MS)
    return () => {
      bitti = true
      clearInterval(t)
    }
  }, [yuklendi])

  // Bekleyen isim ve kurum kayıtlarını sırayla gönderir. true: hepsi kaydedildi.
  const kaydet = useCallback(() => {
    sira.current = sira.current
      .then(async () => {
        if (!kirli.current.size && kurumBekleyen.current === null) return true
        setKayit({ durum: 'kaydediliyor', mesaj: '' })
        let sorun = ''
        for (const [k, v] of [...kirli.current]) {
          const r = await sonucIsimYaz(v.y + 1, v.sira, v.isim, v.okul)
          if (!r.ok) {
            sorun = r.mesaj
            break
          }
          if (kirli.current.get(k) === v) kirli.current.delete(k)
        }
        if (!sorun && kurumBekleyen.current !== null) {
          const gonderilen = kurumBekleyen.current
          const r = await sonucKurumYaz(gonderilen)
          if (!r.ok) sorun = r.mesaj
          else if (kurumBekleyen.current === gonderilen) kurumBekleyen.current = null
        }
        if (sorun) {
          setKayit({ durum: 'hata', mesaj: sorun })
          clearTimeout(kayitZamani.current)
          kayitZamani.current = setTimeout(kaydet, 4000) // kendiliğinden tekrar dener
          return false
        }
        setKayit({ durum: 'tamam', mesaj: '' })
        return true
      })
      .catch(() => false)
    return sira.current
  }, [])

  const kaydetPlanla = useCallback(() => {
    setKayit({ durum: 'bekliyor', mesaj: '' })
    clearTimeout(kayitZamani.current)
    kayitZamani.current = setTimeout(kaydet, KAYIT_GECIKME_MS)
  }, [kaydet])

  useEffect(
    () => () => {
      clearTimeout(kayitZamani.current)
      clearTimeout(onayZamani.current)
    },
    []
  )

  // Kaydedilmemiş yazı varken sayfa kapatılırsa uyar.
  useEffect(() => {
    const uyar = (e) => {
      if (kirli.current.size || kurumBekleyen.current !== null) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', uyar)
    return () => window.removeEventListener('beforeunload', uyar)
  }, [])

  const listeHaritasi = listeAyristir(liste)

  function alanDegisti(y, s, alan, deger) {
    const k = anahtar(y, s)
    setKisiler((onceki) => {
      const yeni = { ...onceki[k], [alan]: deger }
      if (alan === 'isim' && listeHaritasi.has(deger.trim())) yeni.okul = listeHaritasi.get(deger.trim())
      kirli.current.set(k, { y, sira: s, isim: yeni.isim, okul: yeni.okul })
      return { ...onceki, [k]: yeni }
    })
    kaydetPlanla()
  }

  function kurumDegisti(deger) {
    setKurum(deger)
    kurumBekleyen.current = deger
    kaydetPlanla()
  }

  // İleri / Geri / Bekleme: istek sürerken her şey kilitli; başarısızlık açıkça gösterilir.
  const git = useCallback(
    async (hedef) => {
      if (hedef === null || kilit.current) return
      kilit.current = true
      setMesgul(true)
      setHata('')
      try {
        clearTimeout(kayitZamani.current)
        const kaydedildi = await kaydet() // sahnede eski isim görünmesin
        if (!kaydedildi) {
          setHata('İsimler kaydedilemedi, bu yüzden sahne DEĞİŞTİRİLMEDİ. Bağlantıyı kontrol edip tekrar dene.')
          return
        }
        const r = await sonucAdimGit(hedef)
        if (r.ok) {
          setAdim(r.data.adim)
          setBaglanti({ ok: true, son: new Date() })
        } else {
          setHata(
            `Sahne değişmedi: ${r.mesaj}` +
              (r.ag ? ' İstek sunucuya ulaşmış olabilir; aşağıda "Sahnede" yazan ekranı kontrol et.' : '')
          )
          setBaglanti((b) => ({ ...b, ok: !r.ag }))
          const o = await sonucOku() // gerçek durumu yeniden öğren
          if (o.ok) setAdim(o.data.adim)
        }
      } finally {
        kilit.current = false
        setMesgul(false)
      }
    },
    [kaydet]
  )

  const komut = useCallback((k) => git(hedefAdim(k, adimRef.current)), [git])

  useEffect(() => {
    const tus = (e) => {
      if (e.target.matches?.('input, textarea, summary, select')) return
      if (e.target.matches?.('button') && (e.key === ' ' || e.key === 'Enter')) return
      const k = tusKomutu(e.key)
      if (!k) return
      e.preventDefault()
      if (e.repeat || kilit.current || !yuklendi) return
      komut(k)
    }
    window.addEventListener('keydown', tus)
    return () => window.removeEventListener('keydown', tus)
  }, [komut, yuklendi])

  async function temizle() {
    if (kilit.current) return
    if (!temizOnay) {
      setTemizOnay(true)
      clearTimeout(onayZamani.current)
      onayZamani.current = setTimeout(() => setTemizOnay(false), 6000)
      return
    }
    clearTimeout(onayZamani.current)
    setTemizOnay(false)
    kilit.current = true
    setMesgul(true)
    setHata('')
    try {
      clearTimeout(kayitZamani.current)
      kirli.current.clear()
      const r = await sonucTemizle()
      if (r.ok) {
        setKisiler(bosKisiler())
        setAdim(r.data.adim)
        setKayit({ durum: 'tamam', mesaj: '' })
      } else {
        setHata(`Temizlenemedi, sahne değişmedi: ${r.mesaj}`)
        yukle()
      }
    } finally {
      kilit.current = false
      setMesgul(false)
    }
  }

  const bos = bosDereceler(kisiler, adim)
  const kayitYazisi = {
    tamam: ['Tüm değişiklikler kaydedildi', 'text-emerald-400'],
    bekliyor: ['Kaydedilecek…', 'text-gray-400'],
    kaydediliyor: ['Kaydediliyor…', 'text-gray-400'],
    hata: [`KAYDEDİLEMEDİ (tekrar denenecek): ${kayit.mesaj}`, 'text-red-400'],
  }[kayit.durum]

  if (!yuklendi) {
    return (
      <div className="min-h-screen p-6 md:p-10 max-w-3xl mx-auto">
        <Link to="/" className="underline text-blue-300 text-sm">Ana sayfa</Link>
        <h1 className="text-2xl font-extrabold text-blue-400 mt-3">Yarışma Sonuçları – Reji</h1>
        {yuklemeHata ? (
          <div className="mt-6 bg-red-900/40 border border-red-700 rounded-lg p-4">
            <p className="text-red-200">{yuklemeHata}</p>
            <button className={`${anaDugme} mt-3`} onClick={yukle}>Tekrar dene</button>
          </div>
        ) : (
          <p className="mt-6 text-gray-400">Yükleniyor…</p>
        )}
      </div>
    )
  }

  return (
    <div className="min-h-screen p-4 md:p-8 pb-56 md:pb-56">
      <div className="max-w-5xl mx-auto">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-700 pb-3 mb-5">
          <h1 className="text-2xl font-extrabold text-blue-400">Yarışma Sonuçları – Reji</h1>
          <div className="flex flex-wrap items-center gap-4 text-sm">
            <span className={kayitYazisi[1]}>{kayitYazisi[0]}</span>
            <a href="/sahne" target="_blank" rel="noreferrer" className="underline text-blue-300">Sahne sayfasını aç (yeni sekme)</a>
            <Link to="/" className="underline text-blue-300">Ana sayfa</Link>
          </div>
        </header>

        <div className={`${kart} mb-4`}>
          <label className="block">
            <span className="block text-gray-300 text-sm font-bold mb-1">Sahnede üstte görünecek yazı</span>
            <input className={girdiSinifi} value={kurum} maxLength={200} onChange={(e) => kurumDegisti(e.target.value)} />
          </label>
        </div>

        <details className={`${kart} mb-4`}>
          <summary className="cursor-pointer font-bold text-gray-200">Katılımcı listesi (isteğe bağlı, hızlı yazmak için)</summary>
          <p className="text-gray-400 text-sm my-2">
            Her satıra bir öğrenci: <b>Ad Soyad - Okul</b>. İsim kutusuna birkaç harf yazınca listeden seçebilirsin. Bu liste yalnızca bu
            tarayıcıda kalır, veritabanına yazılmaz.
          </p>
          <textarea
            className={girdiSinifi}
            rows={6}
            value={liste}
            onChange={(e) => {
              setListe(e.target.value)
              try {
                localStorage.setItem(LISTE_ANAHTARI, e.target.value)
              } catch {
                /* yoksay */
              }
            }}
          />
          <datalist id="sonuc-adlar">
            {[...listeHaritasi.keys()].map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </details>

        {YARISMALAR.map((ad, y) => (
          <div key={ad} className={`${kart} mb-4`}>
            <h2 className="text-lg font-bold text-emerald-300 mb-3">{y + 1}. {ad}</h2>
            {[1, 2, 3].map((s) => {
              const k = kisiler[anahtar(y, s)]
              return (
                <div key={s} className="grid grid-cols-[2.5rem_1fr] md:grid-cols-[2.5rem_1.3fr_1fr] gap-2 mb-2 items-center">
                  <b className="text-gray-300">{s}.</b>
                  <input
                    className={girdiSinifi}
                    list="sonuc-adlar"
                    autoComplete="off"
                    maxLength={200}
                    placeholder={`${DERECE[s - 1]} – ad soyad`}
                    value={k.isim}
                    onChange={(e) => alanDegisti(y, s, 'isim', e.target.value)}
                  />
                  <input
                    className={`${girdiSinifi} col-span-2 md:col-span-1`}
                    autoComplete="off"
                    maxLength={200}
                    placeholder="Okul (boş kalabilir)"
                    value={k.okul}
                    onChange={(e) => alanDegisti(y, s, 'okul', e.target.value)}
                  />
                </div>
              )
            })}
          </div>
        ))}

        <div className={`${kart} flex flex-wrap items-center gap-3`}>
          <button className={tehlikeDugme} onClick={temizle} disabled={mesgul}>
            {temizOnay ? 'Evet, tüm isimleri sil' : 'İsimleri temizle'}
          </button>
          {temizOnay && (
            <span className="text-amber-300 text-sm">
              Tüm isimler silinecek ve sahne bekleme ekranına dönecek. Silmek için tekrar bas.
            </span>
          )}
        </div>
      </div>

      <div className="fixed left-0 right-0 bottom-0 bg-gray-950 border-t border-gray-600 px-4 py-3 shadow-2xl">
        <div className="max-w-5xl mx-auto">
          {hata && (
            <div role="alert" className="mb-2 bg-red-900/60 border border-red-600 text-red-100 rounded-lg px-3 py-2 text-sm font-bold">
              ⚠ {hata}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1 min-w-[16rem] leading-relaxed">
              <div>
                Sahnede: <b className="text-white">{adimEtiketi(adim)}</b>
                {bos.length > 0 && (
                  <span className="text-amber-300"> ⚠ Bu yarışmada boş derece: {bos.join(', ')}</span>
                )}
              </div>
              <div className="text-sm text-gray-400">
                Sıradaki: {sonrakiEtiketi(adim)} · {adim + 1}/{ADIMLAR.length + 1}
              </div>
              <div className={`text-sm ${baglanti.ok ? 'text-emerald-400' : 'text-red-400 font-bold'}`}>
                {baglanti.ok
                  ? `Bağlantı iyi${baglanti.son ? ` (son: ${saat(baglanti.son)})` : ''}`
                  : `Bağlantı KOPUK. Sahne son ekranı göstermeye devam eder.${baglanti.son ? ` Son başarılı: ${saat(baglanti.son)}` : ''}`}
              </div>
            </div>
            <button className={ikincilDugme} disabled={mesgul} onClick={() => komut('bekle')}>Bekleme ekranı</button>
            <button className={ikincilDugme} disabled={mesgul} onClick={(e) => { e.currentTarget.blur(); komut('geri') }}>◀ Geri</button>
            <button className={anaDugme} disabled={mesgul} onClick={(e) => { e.currentTarget.blur(); komut('ileri') }}>
              {mesgul ? 'Gönderiliyor…' : 'İleri ▶'}
            </button>
          </div>
          <div className="text-xs text-gray-500 mt-1">Kısayollar: → ya da boşluk = ileri · ← = geri · B = bekleme ekranı</div>
        </div>
      </div>
    </div>
  )
}
