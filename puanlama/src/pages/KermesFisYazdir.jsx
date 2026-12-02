import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { FisSayfasi } from '../components/KermesFisSayfasi'
import { kodlariGetir } from '../lib/kermesVeri'
import { fisleriSirala, sayfaSayisi, sayfalaraBol, SAYFA_BASINA_FIS } from '../lib/kermes'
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
  const [fisler, setFisler] = useState(null) // getirilen tüm fişler (sıralı)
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
    setFisler(null)
    setGorunen(0)
    const c = await kodlariGetir({ deger: deger === '' ? null : Number(deger), durum: durum === '' ? null : durum }, setIlerleme)
    setYukleniyor(false)
    if (!c.ok) return setHata(c.mesaj)
    setFisler(fisleriSirala(c.data))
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
        {fisler && sayfalar.length === 0 && <p className="text-amber-300">Bu seçimle basılacak fiş yok (ya da sayfa aralığı dışında).</p>}
      </div>

      <div ref={alan} className="py-4 print:py-0">
        {sayfalar.slice(0, gorunen).map((s, i) => (
          <FisSayfasi key={`${basla}-${i}-${s[0].code}`} fisler={s} />
        ))}
      </div>
    </div>
  )
}
