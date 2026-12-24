import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ADIMLAR, DERECE, OKULLAR, VARSAYILAN_ALT_SATIR, VARSAYILAN_VURGULU, adimEtiketi, bosDereceler, hafizUygula, hafizVarsayilan, hedefAdim,
  komsuYarismaci, okulBul, okuyanIndeksi, sonrakiEtiketi, tusKomutu, unvanliAd, yarismaciListesiAyristir, yarismaciMetni,
} from '../lib/sonuclar'
import {
  sonucAdimGit, sonucBasliklarYaz, sonucHafizYaz, sonucIsimYaz, sonucListeOku, sonucListeYaz, sonucOku, sonucYarismaciGetir,
  sonucYeniYarisma,
} from '../lib/sonucVeri'
import { anaDugme, girdiSinifi, ikincilDugme, kart, tehlikeDugme } from '../lib/stil'

const KAYIT_GECIKME_MS = 600
const YOKLAMA_MS = 3000
const saat = (d) => d.toLocaleTimeString('tr-TR')

const bosKisiler = () => ({ 1: { isim: '', okul: '' }, 2: { isim: '', okul: '' }, 3: { isim: '', okul: '' } })

export default function SonucReji() {
  const [yuklendi, setYuklendi] = useState(false)
  const [yuklemeHata, setYuklemeHata] = useState('')
  const [vurgulu, setVurgulu] = useState(VARSAYILAN_VURGULU)
  const [yarismaAdi, setYarismaAdi] = useState('')
  const [altSatir, setAltSatir] = useState(VARSAYILAN_ALT_SATIR)
  const [okul, setOkul] = useState('') // koordinatör okul id'si ('' = seçilmedi)
  const [kisiler, setKisiler] = useState(bosKisiler)
  const [adim, setAdim] = useState(-1)
  const [mesgul, setMesgul] = useState(false)
  const [hata, setHata] = useState('')
  const [baglanti, setBaglanti] = useState({ ok: true, son: null })
  const [kayit, setKayit] = useState({ durum: 'tamam', mesaj: '' })
  // Yarışmacı listesi (okuma ekranı): listeMetni düzenlenen metin, listeTemel son kaydedilen/yüklenen metin, kayitliListe sunucudaki sıralı liste.
  const [listeMetni, setListeMetni] = useState('')
  const [listeTemel, setListeTemel] = useState('')
  const [kayitliListe, setKayitliListe] = useState([])
  const [listeHata, setListeHata] = useState('')
  const [listeIslem, setListeIslem] = useState(false)
  const [secili, setSecili] = useState(-1)
  const [okuyan, setOkuyan] = useState(null) // sahnedeki yarışmacı { isim, okul } ya da null
  const [hafiz, setHafiz] = useState(false) // "Hafız unvanı ekle"
  const [hafizBekle, setHafizBekle] = useState(false)
  const [temizOnay, setTemizOnay] = useState(false)

  const kilit = useRef(false) // İleri/Geri/Temizle isteği sürerken true (çift tıklamayı ve kısayolu engeller)
  const adimRef = useRef(-1)
  adimRef.current = adim
  const okuyanRef = useRef(null)
  okuyanRef.current = okuyan
  const hafizIstek = useRef(false)
  const listeKirliRef = useRef(false)
  const kirli = useRef(new Map()) // kaydedilmemiş isim alanları (derece -> değerler)
  const basliklar = useRef({ vurgulu: VARSAYILAN_VURGULU, yarisma: '', alt: VARSAYILAN_ALT_SATIR, okul: null }) // en son yazılanlar
  const basliklarKirli = useRef(false) // kaydedilmemiş başlık metni var mı
  const sira = useRef(Promise.resolve(true)) // kayıtlar sırayla yapılır
  const kayitZamani = useRef(null)
  const onayZamani = useRef(null)

  const hazirla = useCallback((d) => {
    const k = bosKisiler()
    for (const r of d.kisiler ?? []) k[r.derece] = { isim: r.isim ?? '', okul: r.okul ?? '' }
    setKisiler(k)
    basliklar.current = { vurgulu: d.vurgulu ?? '', yarisma: d.yarisma_adi ?? '', alt: d.alt_satir ?? '', okul: d.okul ?? null }
    setVurgulu(basliklar.current.vurgulu)
    setYarismaAdi(basliklar.current.yarisma)
    setAltSatir(basliklar.current.alt)
    setOkul(basliklar.current.okul ?? '')
    setAdim(d.adim)
    setOkuyan(d.okuyan ?? null)
    setHafiz(Boolean(d.hafiz))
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

  const listeYukle = useCallback(async () => {
    const r = await sonucListeOku()
    if (!r.ok) {
      setListeHata(r.mesaj)
      return false
    }
    setListeHata('')
    const l = r.data ?? []
    const m = yarismaciMetni(l)
    setKayitliListe(l)
    setListeMetni(m)
    setListeTemel(m)
    setSecili(-1)
    return true
  }, [])

  useEffect(() => {
    if (yuklendi) listeYukle()
  }, [yuklendi, listeYukle])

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
        if (!kilit.current) {
          setAdim(r.data.adim)
          setOkuyan(r.data.okuyan ?? null)
          if (!hafizIstek.current) setHafiz(Boolean(r.data.hafiz))
        }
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
        if (!kirli.current.size && !basliklarKirli.current) return true
        setKayit({ durum: 'kaydediliyor', mesaj: '' })
        let sorun = ''
        for (const [k, v] of [...kirli.current]) {
          const r = await sonucIsimYaz(v.sira, v.isim, v.okul)
          if (!r.ok) {
            sorun = r.mesaj
            break
          }
          if (kirli.current.get(k) === v) kirli.current.delete(k)
        }
        if (!sorun && basliklarKirli.current) {
          const gonderilen = { ...basliklar.current }
          const r = await sonucBasliklarYaz(gonderilen.vurgulu, gonderilen.yarisma, gonderilen.alt, gonderilen.okul)
          if (!r.ok) sorun = r.mesaj
          else if (JSON.stringify(basliklar.current) === JSON.stringify(gonderilen)) basliklarKirli.current = false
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
      if (kirli.current.size || basliklarKirli.current || listeKirliRef.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('beforeunload', uyar)
    return () => window.removeEventListener('beforeunload', uyar)
  }, [])

  const ayrisan = useMemo(() => yarismaciListesiAyristir(listeMetni), [listeMetni])
  const listeKirli = listeMetni !== listeTemel
  listeKirliRef.current = listeKirli
  const okuyanIdx = okuyanIndeksi(kayitliListe, okuyan)

  function alanDegisti(sira, alan, deger) {
    setKisiler((onceki) => {
      const yeni = { ...onceki[sira], [alan]: deger }
      kirli.current.set(sira, { sira, isim: yeni.isim, okul: yeni.okul })
      return { ...onceki, [sira]: yeni }
    })
    kaydetPlanla()
  }

  // Koordinatör okul seçilince yarışma adı o okulun yarışmasıyla dolar (sonra elle değiştirilebilir).
  function okulSecildi(deger) {
    const o = deger ? okulBul(deger) : null
    setOkul(o ? o.id : '')
    basliklar.current = { ...basliklar.current, okul: o ? o.id : null, ...(o ? { yarisma: o.yarisma } : {}) }
    if (o) setYarismaAdi(o.yarisma)
    basliklarKirli.current = true
    kaydetPlanla()
    const h = hafizVarsayilan(o ? o.id : null)
    if (h !== hafiz) hafizDegisti(h)
  }

  async function hafizDegisti(v) {
    setHafiz(v)
    setHafizBekle(true)
    hafizIstek.current = true
    try {
      const r = await sonucHafizYaz(v)
      if (!r.ok) {
        setHata(`Hafız unvanı kaydedilemedi: ${r.mesaj}`)
        const o = await sonucOku()
        if (o.ok) setHafiz(Boolean(o.data.hafiz))
      }
    } finally {
      hafizIstek.current = false
      setHafizBekle(false)
    }
  }

  function baslikDegisti(alan, deger) {
    basliklar.current = { ...basliklar.current, [alan]: deger }
    basliklarKirli.current = true
    if (alan === 'vurgulu') setVurgulu(deger)
    else if (alan === 'yarisma') setYarismaAdi(deger)
    else setAltSatir(deger)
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
          setOkuyan(null) // adım değişince sahnedeki yarışmacı sunucuda da temizlenir
          setBaglanti({ ok: true, son: new Date() })
        } else {
          setHata(
            `Sahne değişmedi: ${r.mesaj}` +
              (r.ag ? ' İstek sunucuya ulaşmış olabilir; aşağıda "Sahnede" yazan ekranı kontrol et.' : '')
          )
          setBaglanti((b) => ({ ...b, ok: !r.ag }))
          const o = await sonucOku() // gerçek durumu yeniden öğren
          if (o.ok) {
            setAdim(o.data.adim)
            setOkuyan(o.data.okuyan ?? null)
          }
        }
      } finally {
        kilit.current = false
        setMesgul(false)
      }
    },
    [kaydet]
  )

  // Okuma ekranındayken "bekle" komutu adım -1'de de çalışır (okuma ekranını kapatır).
  const komut = useCallback(
    (k) => (k === 'bekle' && okuyanRef.current ? git(-1) : git(hedefAdim(k, adimRef.current))),
    [git]
  )

  useEffect(() => {
    const tus = (e) => {
      if (e.target.matches?.('input, textarea, summary, select')) return
      if (e.target.matches?.('button') && (e.key === ' ' || e.key === 'Enter')) return
      const k = tusKomutu(e.key)
      if (!k) return
      e.preventDefault()
      if (e.repeat || kilit.current || !yuklendi) return
      if (okuyanRef.current && k !== 'bekle') return // okuma ekranındayken ok tuşları ekranı/yarışmacıyı yanlışlıkla değiştirmesin
      komut(k)
    }
    window.addEventListener('keydown', tus)
    return () => window.removeEventListener('keydown', tus)
  }, [komut, yuklendi])

  async function listeKaydet() {
    if (listeIslem || ayrisan.hatalar.length || !listeKirli) return
    setListeIslem(true)
    setListeHata('')
    try {
      const r = await sonucListeYaz(ayrisan.satirlar)
      if (!r.ok) {
        setListeHata(`Liste kaydedilemedi: ${r.mesaj}${r.ag ? ' (İstek sunucuya ulaşmış olabilir; "Listeyi yeniden yükle" ile sunucudaki hâli gör.)' : ''}`)
        return
      }
      await listeYukle() // sunucudaki sıralı hâli getirir; metin kutusu da buna göre düzenlenir
    } finally {
      setListeIslem(false)
    }
  }

  // Seçili yarışmacıyı sahneye getirir (okuma ekranı). Önce bekleyen başlık/derece kayıtları gönderilir.
  async function sahneyeGetir(idx) {
    const y = kayitliListe[idx]
    if (!y || kilit.current || listeKirli) return
    kilit.current = true
    setMesgul(true)
    setHata('')
    try {
      clearTimeout(kayitZamani.current)
      if (!(await kaydet())) {
        setHata('Değişiklikler kaydedilemedi, bu yüzden sahne DEĞİŞTİRİLMEDİ. Bağlantıyı kontrol edip tekrar dene.')
        return
      }
      const r = await sonucYarismaciGetir(y.id)
      if (r.ok) {
        setAdim(r.data.adim)
        setOkuyan({ isim: y.isim, okul: y.okul })
        setSecili(idx)
        setBaglanti({ ok: true, son: new Date() })
      } else {
        setHata(`Sahne değişmedi: ${r.mesaj}` + (r.ag ? ' İstek sunucuya ulaşmış olabilir; aşağıdaki "Sahnede" satırını kontrol et.' : ''))
        setBaglanti((b) => ({ ...b, ok: !r.ag }))
        const o = await sonucOku()
        if (o.ok) {
          setAdim(o.data.adim)
          setOkuyan(o.data.okuyan ?? null)
        }
      }
    } finally {
      kilit.current = false
      setMesgul(false)
    }
  }

  // 1., 2., 3. için listeden seçim: ad ve okul dolar; Hafız işaretliyse ada unvan eklenir (iki kez eklenmez).
  function secimUygula(derece, y) {
    setKisiler((onceki) => {
      const yeni = { isim: unvanliAd(y.isim, hafiz), okul: y.okul }
      kirli.current.set(derece, { sira: derece, isim: yeni.isim, okul: yeni.okul })
      return { ...onceki, [derece]: yeni }
    })
    kaydetPlanla()
  }

  async function yeniYarisma() {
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
      // Vurgulu başlık ve alt satırdaki bekleyen değişiklik önce kaydedilir (yeni yarışmada kalacaklar).
      kirli.current.clear()
      if (basliklarKirli.current) {
        const k = await kaydet()
        if (!k) {
          setHata('Başlıklar kaydedilemedi, bu yüzden yeni yarışma BAŞLATILMADI. Bağlantıyı kontrol edip tekrar dene.')
          return
        }
      }
      const r = await sonucYeniYarisma()
      if (r.ok) {
        setKisiler(bosKisiler())
        basliklar.current = { ...basliklar.current, yarisma: '', okul: null }
        setYarismaAdi('')
        setOkul('')
        setKayitliListe([])
        setListeMetni('')
        setListeTemel('')
        setListeHata('')
        setSecili(-1)
        setOkuyan(null)
        setHafiz(false)
        setAdim(r.data.adim)
        setKayit({ durum: 'tamam', mesaj: '' })
      } else {
        setHata(`Yeni yarışma başlatılamadı, sahne değişmedi: ${r.mesaj}`)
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

        <div className={`${kart} mb-4 grid gap-3 md:grid-cols-3`}>
          <label className="block">
            <span className="block text-gray-300 text-sm font-bold mb-1">Vurgulu başlık (altın, süslü yazı)</span>
            <input className={girdiSinifi} value={vurgulu} maxLength={200} onChange={(e) => baslikDegisti('vurgulu', e.target.value)} />
          </label>
          <label className="block md:col-span-2">
            <span className="block text-gray-300 text-sm font-bold mb-1">Yarışma adı</span>
            <input
              className={girdiSinifi}
              value={yarismaAdi}
              maxLength={200}
              placeholder="Örnek: İmam Hatip Ortaokulları Arası Hafızlık Yarışması"
              onChange={(e) => baslikDegisti('yarisma', e.target.value)}
            />
          </label>
          <label className="block md:col-span-3">
            <span className="block text-gray-300 text-sm font-bold mb-1">Koordinatör okul (seçilince sahnede adı ve logosu görünür, yarışma adı dolar)</span>
            <select className={girdiSinifi} value={okul} onChange={(e) => okulSecildi(e.target.value)}>
              <option value="">— Seçilmedi (sahnede okul görünmez) —</option>
              {OKULLAR.map((o) => (
                <option key={o.id} value={o.id}>{o.ad}</option>
              ))}
            </select>
          </label>
          <label className="block md:col-span-3">
            <span className="block text-gray-300 text-sm font-bold mb-1">Alt satır (yarışma adının altında)</span>
            <input className={girdiSinifi} value={altSatir} maxLength={200} onChange={(e) => baslikDegisti('alt', e.target.value)} />
          </label>
        </div>

        <div className={`${kart} mb-4`}>
          <h2 className="text-lg font-bold text-emerald-300 mb-1">Yarışmacı listesi ve okuma ekranı</h2>
          <p className="text-gray-400 text-sm mb-2">
            Her satıra bir yarışmacı: <b>3 Ali Örnek, Okul Adı</b>. Baştaki numara ve virgülden sonraki okul isteğe bağlıdır. Soyadı (son kelime)
            otomatik büyük harfe çevrilir. Sahneye <b>yalnızca okuyanın adı</b> gider; okul adı ve liste sahneye gönderilmez.
          </p>
          <textarea
            className={girdiSinifi}
            rows={7}
            spellCheck={false}
            placeholder={'1 Ali Örnek, Örnek Okulu\n2 Ayşe Deneme, Deneme Okulu\nVeli Test'}
            value={listeMetni}
            onChange={(e) => setListeMetni(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-3 mt-2">
            <button className={listeKirli ? anaDugme : ikincilDugme} disabled={listeIslem || !listeKirli || ayrisan.hatalar.length > 0} onClick={listeKaydet}>
              {listeIslem ? 'Kaydediliyor…' : listeKirli ? 'Listeyi kaydet *' : 'Listeyi kaydet'}
            </button>
            <button className={ikincilDugme} disabled={listeIslem} onClick={() => { if (!listeKirli || window.confirm('Kaydedilmemiş değişiklikler silinecek. Sunucudaki liste yüklensin mi?')) listeYukle() }}>
              Listeyi yeniden yükle
            </button>
            <span className={`text-sm ${listeKirli ? 'text-amber-300 font-bold' : 'text-emerald-400'}`}>
              {listeKirli ? 'Kaydedilmemiş değişiklik var (sahneye getirmek için önce kaydet)' : `Kaydedildi (${kayitliListe.length} yarışmacı)`}
            </span>
          </div>
          {ayrisan.hatalar.length > 0 && (
            <div role="alert" className="mt-2 text-sm text-red-300">
              Kaydedilemez: {ayrisan.hatalar.map((h) => (h.satir ? `satır ${h.satir}: ${h.mesaj}` : h.mesaj)).join(' · ')}
            </div>
          )}
          {ayrisan.tekrarlar.length > 0 && (
            <div className="mt-2 text-sm text-amber-300">
              ⚠ Aynı numara birden fazla yazılmış: {ayrisan.tekrarlar.join(', ')}. Yine de kaydedebilirsin; aynı numaralılar yazılış sırasına göre dizilir.
            </div>
          )}
          {listeHata && (
            <div role="alert" className="mt-2 text-sm text-red-300 font-bold">⚠ {listeHata}</div>
          )}

          <label className="flex items-start gap-2 mt-4 text-gray-200">
            <input
              type="checkbox"
              className="mt-1.5"
              checked={hafiz}
              disabled={hafizBekle}
              onChange={(e) => hafizDegisti(e.target.checked)}
            />
            <span className="font-bold whitespace-nowrap">Hafız unvanı ekle</span>
            <span className="text-gray-400 text-sm">
              (okuma ekranındaki ada ve listeden seçilen derecelere "Hafız" eklenir; koordinatör okul seçilince Emine Konukoğlu ve Boyacı Mahmut Ziylan için
              işaretli, Mahmudiye için işaretsiz gelir)
            </span>
          </label>

          <div className="mt-4">
            <div className="text-gray-300 text-sm font-bold mb-1">Kaydedilen liste (numaraya göre; numarasızlar altta){kayitliListe.length ? ` – ${kayitliListe.length} yarışmacı` : ''}</div>
            {kayitliListe.length === 0 ? (
              <div className="text-gray-500 text-sm">Henüz kaydedilmiş yarışmacı yok.</div>
            ) : (
              <div className="max-h-64 overflow-y-auto rounded-lg border border-gray-700 divide-y divide-gray-800">
                {kayitliListe.map((y, i) => {
                  const sahnede = i === okuyanIdx
                  return (
                    <button
                      key={y.id}
                      type="button"
                      onClick={() => setSecili(i)}
                      className={`w-full text-left px-3 py-2 flex items-center gap-3 ${
                        sahnede ? 'bg-emerald-900/60 border-l-4 border-emerald-400' : i === secili ? 'bg-blue-900/50 border-l-4 border-blue-400' : 'bg-gray-900/40 border-l-4 border-transparent hover:bg-gray-800'
                      }`}
                    >
                      <span className="w-10 text-right text-gray-400 tabular-nums">{y.sira ?? '–'}</span>
                      <span className="flex-1">
                        <b className="text-white">{y.isim}</b>
                        {y.okul && <span className="text-gray-400"> — {y.okul}</span>}
                      </span>
                      {sahnede && <span className="text-emerald-300 text-xs font-bold">SAHNEDE</span>}
                    </button>
                  )
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-3">
            <button
              className={ikincilDugme}
              disabled={mesgul || listeKirli || komsuYarismaci(kayitliListe, okuyanIdx, secili, 'onceki') === null}
              onClick={() => sahneyeGetir(komsuYarismaci(kayitliListe, okuyanIdx, secili, 'onceki'))}
            >
              ◀ Önceki yarışmacı
            </button>
            <button
              className={anaDugme}
              disabled={mesgul || listeKirli || komsuYarismaci(kayitliListe, okuyanIdx, secili, 'sonraki') === null}
              onClick={() => sahneyeGetir(komsuYarismaci(kayitliListe, okuyanIdx, secili, 'sonraki'))}
            >
              Sonraki yarışmacı ▶
            </button>
            <button className={ikincilDugme} disabled={mesgul || listeKirli || secili < 0} onClick={() => sahneyeGetir(secili)}>
              Seçiliyi sahneye getir
            </button>
            <button className={ikincilDugme} disabled={mesgul || !okuyan} onClick={() => git(-1)}>
              Bekleme ekranına dön
            </button>
          </div>
          <div className="text-xs text-gray-500 mt-1">
            "Sonraki/Önceki" sahnedeki yarışmacıdan, o yoksa seçili satırdan, o da yoksa baştan devam eder. Okuma ekranındayken ok tuşları kapalıdır.
          </div>
        </div>

        <div className={`${kart} mb-4`}>
          <h2 className="text-lg font-bold text-emerald-300 mb-3">Dereceler</h2>
          {[1, 2, 3].map((s) => {
            const k = kisiler[s]
            return (
              <div key={s} className="grid grid-cols-[2.5rem_1fr] md:grid-cols-[2.5rem_1.3fr_1fr_1fr] gap-2 mb-2 items-center">
                <b className="text-gray-300">{s}.</b>
                <input
                  className={girdiSinifi}
                  autoComplete="off"
                  maxLength={200}
                  placeholder={`${DERECE[s - 1]} – ad soyad`}
                  value={k.isim}
                  onChange={(e) => alanDegisti(s, 'isim', e.target.value)}
                />
                <input
                  className={`${girdiSinifi} col-span-2 md:col-span-1`}
                  autoComplete="off"
                  maxLength={200}
                  placeholder="Okul (boş kalabilir)"
                  value={k.okul}
                  onChange={(e) => alanDegisti(s, 'okul', e.target.value)}
                />
                <select
                  className={`${girdiSinifi} col-span-2 md:col-span-1`}
                  aria-label={`${s}. için listeden seç`}
                  value=""
                  disabled={!kayitliListe.length}
                  onChange={(e) => {
                    const y = kayitliListe[Number(e.target.value)]
                    if (y) secimUygula(s, y)
                  }}
                >
                  <option value="">{kayitliListe.length ? 'Listeden seç…' : 'Liste boş'}</option>
                  {kayitliListe.map((y, i) => (
                    <option key={y.id} value={i}>{`${y.sira ? `${y.sira}. ` : ''}${y.isim}`}</option>
                  ))}
                </select>
              </div>
            )
          })}
        </div>

        <div className={`${kart} flex flex-wrap items-center gap-3`}>
          <button className={tehlikeDugme} onClick={yeniYarisma} disabled={mesgul}>
            {temizOnay ? 'Evet, yeni yarışma başlat' : 'Yeni yarışma'}
          </button>
          {temizOnay ? (
            <span className="text-amber-300 text-sm">
              Yarışma adı, koordinatör okul seçimi, yarışmacı listesi, Hafız unvanı seçimi ve tüm isimler silinecek, sahne bekleme ekranına dönecek (vurgulu başlık ve alt satır kalır). Onaylamak için tekrar bas.
            </span>
          ) : (
            <span className="text-gray-400 text-sm">Bir sonraki yarışmaya geçerken kullan.</span>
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
                Sahnede: <b className="text-white">{okuyan && adim === -1 ? `Okuma ekranı – ${hafizUygula(okuyan.isim, hafiz)}` : adimEtiketi(adim)}</b>
                {bos.length > 0 && (
                  <span className="text-amber-300"> ⚠ Bu yarışmada boş derece: {bos.join(', ')}</span>
                )}
              </div>
              <div className="text-sm text-gray-400">
                Sıradaki: {sonrakiEtiketi(adim)} · {adim + 1}/{ADIMLAR.length}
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
          <div className="text-xs text-gray-500 mt-1">Kısayollar: → ya da boşluk = ileri · ← = geri · B = bekleme ekranı{okuyan ? ' · (okuma ekranındayken ok tuşları kapalı)' : ''}</div>
        </div>
      </div>
    </div>
  )
}
