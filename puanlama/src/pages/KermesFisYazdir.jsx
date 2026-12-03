import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FisSayfasi } from '../components/KermesFisSayfasi'
import { kodlariGetir } from '../lib/kermesVeri'
import { metinIndir } from '../lib/dosyaIndir'
import { bilgi, hataGoster, onayla } from '../lib/kermesUyari'
import {
  DEGERLER,
  SAYFA_BASINA_FIS,
  degerAdetleri,
  fisleriSirala,
  haricTut,
  kodDosyaAdi,
  kodListesiAyristir,
  kodlarCsv,
  kodlarTamMi,
  sayfaSayisi,
  sayfalaraBol,
  tl,
} from '../lib/kermes'
import logo from '../assets/okul-logo.png'
import './kermesYazdir.css'

const DURUMLAR = [
  { deger: 'printed', ad: 'Yalnızca henüz satılmamışlar' },
  { deger: 'sold', ad: 'Satılmış (sayılmamış)' },
  { deger: 'redeemed', ad: 'Sayılmış' },
  { deger: '', ad: 'Hepsi' },
]
const PARCA = 4 // bir seferde render edilen sayfa sayısı (tarayıcı donmasın)

// Logo (tek adres) yüklenip çözülene kadar yazdırmayı bekletir; yüklenmeden yazdırılırsa logo boş çıkar.
function logoyuYukle() {
  return new Promise((coz) => {
    const img = new Image()
    img.onload = () => (img.decode ? img.decode().catch(() => {}).then(() => coz(true)) : coz(true))
    img.onerror = () => coz(false)
    img.src = logo
  })
}

export default function KermesFisYazdir() {
  const [deger, setDeger] = useState('')
  const [durum, setDurum] = useState('printed')
  const [basla, setBasla] = useState(1)
  const [kac, setKac] = useState('')
  const [getirilen, setGetirilen] = useState(null) // sunucudan gelen (değer/durum filtreli) fişler, hariç tutma ÖNCESİ
  const [haric, setHaric] = useState(null) // yüklenen hariç tutma listesi: { ad, ...kodListesiAyristir çıktısı }. YALNIZCA bellekte
  const [indiriliyor, setIndiriliyor] = useState(false)
  const [indirmeIlerleme, setIndirmeIlerleme] = useState(0)
  const dosyaGirdisi = useRef(null)
  const [yukleniyor, setYukleniyor] = useState(false)
  const [ilerleme, setIlerleme] = useState(0)
  const [hata, setHata] = useState('')
  const [gorunen, setGorunen] = useState(0) // render edilen sayfa sayısı
  const [logoHazir, setLogoHazir] = useState(false)
  const [logoHata, setLogoHata] = useState(false)
  const alan = useRef(null)

  useEffect(() => {
    let iptal = false
    logoyuYukle().then((ok) => {
      if (iptal) return
      setLogoHazir(ok)
      setLogoHata(!ok)
    })
    return () => {
      iptal = true
    }
  }, [])

  // Sıra: sunucu listesi -> hariç tutma -> sıralama -> sayfalara bölme. (Sayfa ayarları hariç tutulmuş listeye göre çalışır.)
  const haricSonuc = useMemo(() => (getirilen ? haricTut(getirilen, haric?.kodlar) : null), [getirilen, haric])
  const fisler = useMemo(() => (haricSonuc ? fisleriSirala(haricSonuc.kalan) : null), [haricSonuc])

  const sayfalar = useMemo(
    () => (fisler ? sayfalaraBol(fisler, { baslaSayfa: basla, kacSayfa: kac === '' ? null : kac }) : []),
    [fisler, basla, kac]
  )

  // Sayfaları parça parça göster (3000 fiş = 125 sayfa; tek seferde render tarayıcıyı dondurur)
  useEffect(() => {
    if (gorunen >= sayfalar.length) return undefined
    const id = requestAnimationFrame(() => setGorunen((g) => Math.min(g + PARCA, sayfalar.length)))
    return () => cancelAnimationFrame(id)
  }, [gorunen, sayfalar.length])

  async function getir() {
    setYukleniyor(true)
    setHata('')
    setGetirilen(null)
    setGorunen(0)
    const c = await kodlariGetir({ deger: deger === '' ? null : Number(deger), durum: durum === '' ? null : durum }, setIlerleme)
    setYukleniyor(false)
    if (!c.ok) return setHata(c.mesaj)
    setGetirilen(c.data)
  }

  // TÜM kodları (tüm değer ve durumlar) indirir. Sayfalama bitmeden/hata olursa/tutarsızsa HİÇBİR dosya indirilmez.
  async function tumKodlariIndir() {
    if (indiriliyor) return
    setIndiriliyor(true)
    setIndirmeIlerleme(0)
    const c = await kodlariGetir({ deger: null, durum: null }, setIndirmeIlerleme)
    setIndiriliyor(false)
    if (!c.ok) return hataGoster(`Kodlar eksiksiz alınamadı, dosya indirilmedi. ${c.mesaj ?? ''}`.trim())
    const tam = kodlarTamMi(c.data)
    if (!tam.tamam) {
      const neden = { bos: 'Hiç fiş bulunamadı.', gecersiz_kod: 'Geçersiz bir kod geldi.', sira_veya_tekrar: 'Kodların sırası ya da tekrarı tutarsız geldi.' }[tam.neden]
      return hataGoster(`Liste doğrulanamadı, dosya indirilmedi. ${neden}`)
    }
    const t = degerAdetleri(c.data)
    const satirlar = DEGERLER.map((d) => `<tr><td style="text-align:left;padding-right:1em">${tl(d)}</td><td style="text-align:right"><b>${t[d]}</b> adet</td></tr>`).join('')
    const onay = await onayla({
      baslik: `${t.toplam} fiş kodu indirilsin mi?`,
      html:
        `<table style="margin:0 auto 1em">${satirlar}<tr><td style="text-align:left;padding-right:1em;border-top:1px solid #888"><b>Toplam</b></td><td style="text-align:right;border-top:1px solid #888"><b>${t.toplam}</b> adet</td></tr></table>` +
        '<p style="color:#f59e0b"><b>Bu dosya geçerli fiş kodlarını içerir; kimseyle paylaşma ve herkese açık yere koyma.</b></p>',
      onayMetni: 'İndir',
    })
    if (onay) metinIndir(kodlarCsv(c.data), kodDosyaAdi())
  }

  async function haricListeYukle(e) {
    const dosya = e.target.files?.[0]
    e.target.value = '' // aynı dosya yeniden seçilebilsin
    if (!dosya) return
    if (dosya.size > 5 * 1024 * 1024) return hataGoster('Dosya çok büyük (en çok 5 MB). Kod listesi CSV dosyasını seçtiğinden emin ol.')
    let metin
    try {
      metin = await dosya.text() // yalnızca tarayıcıda okunur, hiçbir yere gönderilmez
    } catch {
      return hataGoster('Dosya okunamadı.')
    }
    const r = kodListesiAyristir(metin)
    if (r.gecerli === 0) {
      return hataGoster(`Dosyada geçerli fiş kodu bulunamadı (${r.satir} satır, ${r.gecersiz} geçersiz). Doğru dosyayı seçtiğinden emin ol.`)
    }
    setHaric({ ad: dosya.name, ...r })
    setGorunen(0)
    if (r.gecersiz > 0) {
      bilgi('Bazı satırlar atlandı', `${r.gecersiz} satır geçerli bir kod değildi ve yok sayıldı. ${r.gecerli} geçerli kod hariç tutulacak.`, 'warning')
    }
  }

  function haricListeKaldir() {
    setHaric(null)
    setGorunen(0)
  }

  const hazir = Boolean(fisler) && gorunen >= sayfalar.length && sayfalar.length > 0
  const toplamSayfa = fisler ? sayfaSayisi(fisler.length) : 0

  async function yazdir() {
    // Görseller çözülmüş olmalı (aynı adres, tarayıcı önbelleğinden gelir)
    const imgler = [...(alan.current?.querySelectorAll('img') ?? [])]
    await Promise.race([
      Promise.all(imgler.slice(0, 1).map((i) => (i.decode ? i.decode().catch(() => {}) : null))),
      new Promise((r) => setTimeout(r, 5000)),
    ])
    window.print()
  }

  const alanSinifi = 'h-11 px-3 rounded-lg border border-gray-400 bg-white text-black w-full'

  return (
    <div className="yazdir-kok">
      <div className="yazdir-arac bg-gray-900 text-white p-4 md:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-extrabold">Fiş yazdır</h1>
          <Link to="/kermes/uret" className="underline text-blue-300">
            ← Fiş Üret sayfasına dön
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block">
            <span className="text-sm font-bold text-gray-300">Değer</span>
            <select className={alanSinifi} value={deger} onChange={(e) => setDeger(e.target.value)}>
              <option value="">Hepsi</option>
              <option value="5">5 ₺</option>
              <option value="10">10 ₺</option>
              <option value="20">20 ₺</option>
              <option value="50">50 ₺</option>
              <option value="100">100 ₺</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-bold text-gray-300">Durum</span>
            <select className={alanSinifi} value={durum} onChange={(e) => setDurum(e.target.value)}>
              {DURUMLAR.map((d) => (
                <option key={d.deger} value={d.deger}>
                  {d.ad}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-bold text-gray-300">Kaçıncı sayfadan başla</span>
            <input
              type="number"
              min="1"
              className={alanSinifi}
              value={basla}
              onChange={(e) => {
                setBasla(e.target.value)
                setGorunen(0)
              }}
            />
          </label>
          <label className="block">
            <span className="text-sm font-bold text-gray-300">Kaç sayfa (boş = hepsi)</span>
            <input
              type="number"
              min="1"
              placeholder="hepsi"
              className={alanSinifi}
              value={kac}
              onChange={(e) => {
                setKac(e.target.value)
                setGorunen(0)
              }}
            />
          </label>
        </div>

        {/* Kod listesi: indirme ve hariç tutma (yalnızca yönetici sayfası; kodlar yalnızca bellekte tutulur) */}
        <div className="rounded-lg border border-gray-600 p-3 space-y-3">
          <p className="font-bold text-gray-200">Önceden basılan fişleri hariç tutma</p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={tumKodlariIndir}
              disabled={indiriliyor || yukleniyor}
              className="bg-gray-700 hover:bg-gray-600 disabled:opacity-60 font-bold rounded-lg px-4 py-2 border border-gray-500"
            >
              {indiriliyor ? `Kodlar indiriliyor… (${indirmeIlerleme})` : 'Tüm kodları indir (CSV)'}
            </button>
            <input ref={dosyaGirdisi} type="file" accept=".csv,.txt,text/csv,text/plain" className="hidden" onChange={haricListeYukle} />
            <button
              type="button"
              onClick={() => dosyaGirdisi.current?.click()}
              className="bg-gray-700 hover:bg-gray-600 font-bold rounded-lg px-4 py-2 border border-gray-500"
            >
              Hariç tutulacak kod listesi (CSV) yükle
            </button>
            {haric && (
              <button type="button" onClick={haricListeKaldir} className="bg-red-900/50 hover:bg-red-700 text-red-200 font-bold rounded-lg px-4 py-2 border border-red-800">
                Listeyi kaldır ({haric.ad})
              </button>
            )}
          </div>
          <p className="text-sm text-gray-400">
            Dosya yalnızca bu tarayıcıda okunur, hiçbir yere gönderilmez ve saklanmaz; sayfa yenilenince kaybolur.
          </p>
        </div>

        {haric && (
          <div className="rounded-lg border-2 border-amber-400 bg-amber-100 p-3 text-amber-950 font-semibold" role="status">
            <p>
              {haric.gecerli} kod hariç tutuluyor
              {fisler ? (
                <>
                  {' '}
                  (bu listede {haricSonuc.cikarilan} tanesi bulundu); yazdırılacak <b>{fisler.length}</b> fiş.
                </>
              ) : (
                '; önce "Fişleri getir"e basın.'
              )}
            </p>
            {fisler && haricSonuc.cikarilan === 0 && (
              <p className="mt-1">Dikkat: yüklenen listedeki hiçbir kod getirilen fişlerle eşleşmedi. Doğru dosya ve filtreler olduğundan emin olun.</p>
            )}
            {fisler && fisler.length === 0 && <p className="mt-1">Yazdırılacak yeni fiş yok.</p>}
            {(haric.gecersiz > 0 || haric.tekrar > 0) && (
              <p className="mt-1 text-sm font-normal">
                Dosyada {haric.gecersiz} geçersiz satır atlandı, {haric.tekrar} tekrar eden kod yok sayıldı.
              </p>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={getir} disabled={yukleniyor} className="bg-blue-600 hover:bg-blue-500 disabled:opacity-60 font-bold rounded-lg px-5 py-3">
            {yukleniyor ? `Kodlar getiriliyor… (${ilerleme})` : 'Fişleri getir'}
          </button>
          <button
            type="button"
            onClick={yazdir}
            disabled={!hazir || !logoHazir}
            className="bg-green-600 hover:bg-green-500 disabled:opacity-40 font-bold rounded-lg px-5 py-3"
          >
            Yazdır
          </button>
          {fisler && (
            <span className="text-gray-300">
              {fisler.length} fiş = {toplamSayfa} sayfa (sayfada {SAYFA_BASINA_FIS} fiş) · gösterilen: {sayfalar.length} sayfa
              {gorunen < sayfalar.length && ` (hazırlanıyor ${gorunen}/${sayfalar.length})`}
            </span>
          )}
          {!logoHazir && !logoHata && <span className="text-amber-300">Logo yükleniyor…</span>}
          {logoHata && <span className="text-red-300">Logo yüklenemedi; yazdırma kapalı.</span>}
        </div>

        <p className="bg-amber-100 text-amber-900 rounded-lg p-3 font-semibold">
          Yazdır penceresinde <b>"Arka plan grafikleri"</b> seçeneğini AÇIN, ölçeği <b>%100</b> yapın (kağıda sığdır/otomatik OLMASIN),
          kağıt boyutu <b>A4</b>, kenar boşlukları <b>Yok</b> olsun. Önce <b>1 sayfa</b> deneme yazdırıp barkodu okuyucu ile deneyin.
        </p>
        {hata && <p className="bg-red-900/60 border border-red-700 rounded-lg p-3">{hata}</p>}
        {fisler && sayfalar.length === 0 && (
          <p className="text-amber-300">
            {fisler.length === 0 ? 'Yazdırılacak yeni fiş yok.' : 'Bu seçimle basılacak fiş yok (sayfa aralığı dışında).'}
          </p>
        )}
      </div>

      <div ref={alan} className="py-4 print:py-0">
        {sayfalar.slice(0, gorunen).map((s, i) => (
          <FisSayfasi key={`${basla}-${i}-${s[0].code}`} fisler={s} />
        ))}
      </div>
    </div>
  )
}
