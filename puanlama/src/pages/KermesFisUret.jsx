import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import KermesUst from '../components/KermesUst'
import { kermesRapor, kermesSifirla, kermesUret, standEkle, standGuncelle, standlariGetir } from '../lib/kermesVeri'
import { degerlerToplami, DEGERLER, tl } from '../lib/kermes'
import { bilgi, hataGoster, kelimeyleOnayla, onayla } from '../lib/kermesUyari'
import { anaDugme, girdiSinifi, ikincilDugme, kart, tehlikeDugme } from '../lib/stil'

const VARSAYILAN = { 5: 1500, 10: 1000, 20: 500, 50: 100, 100: 0 }
const ENCOK = 5000

export default function KermesFisUret() {
  const [adetler, setAdetler] = useState(() => Object.fromEntries(DEGERLER.map((d) => [d, String(VARSAYILAN[d])])))
  const [rapor, setRapor] = useState(null)
  const [standlar, setStandlar] = useState([])
  const [hata, setHata] = useState('')
  const [uretiliyor, setUretiliyor] = useState(false)
  const [yeniStand, setYeniStand] = useState('')
  const [duzenlenen, setDuzenlenen] = useState(null) // { id, ad }
  const [islemde, setIslemde] = useState(false)

  const yukle = useCallback(async () => {
    const [r, s] = await Promise.all([kermesRapor(), standlariGetir()])
    if (!r.ok || !s.ok) setHata((r.ok ? s.mesaj : r.mesaj) ?? 'Veri okunamadı.')
    else {
      setHata('')
      setRapor(r.data)
      setStandlar(s.data)
    }
  }, [])
  useEffect(() => {
    yukle()
  }, [yukle])

  const mevcut = rapor ? degerlerToplami(rapor.degerler) : null
  const sayilar = DEGERLER.map((d) => Number(adetler[d]))
  const gecerli = sayilar.every((n) => Number.isInteger(n) && n >= 0 && n <= ENCOK) && sayilar.reduce((a, b) => a + b, 0) >= 1
  const toplamAdet = gecerli ? sayilar.reduce((a, b) => a + b, 0) : 0
  const toplamTl = gecerli ? sayilar.reduce((t, n, i) => t + n * DEGERLER[i], 0) : 0

  async function uret() {
    if (!gecerli || uretiliyor) return
    const ek = mevcut && mevcut.basilan > 0
    const onay = await onayla({
      baslik: `${toplamAdet} fiş üretilsin mi?`,
      html:
        `<p>${DEGERLER.map((d, i) => `${sayilar[i]} adet ${d} ₺`).join(' · ')}</p>` +
        `<p><b>Toplam ${toplamAdet} fiş (${tl(toplamTl)})</b></p>` +
        (ek ? `<p style="color:#f59e0b"><b>Daha önce ${mevcut.basilan} fiş üretilmiş. Bunlar EK fişlerdir; var olanların yerine geçmez.</b></p>` : ''),
      onayMetni: 'Üret',
    })
    if (!onay) return
    setUretiliyor(true)
    const c = await kermesUret(...sayilar)
    setUretiliyor(false)
    if (!c.ok) return hataGoster(c.mesaj)
    await bilgi('Fişler üretildi', `${c.data.toplam} fiş oluşturuldu. Yazdırmak için "Fiş yazdır" sayfasını kullanın.`)
    yukle()
  }

  async function standIslemi(yap) {
    setIslemde(true)
    const c = await yap()
    setIslemde(false)
    if (!c.ok) hataGoster(c.mesaj)
    else yukle()
    return c.ok
  }

  async function sifirla() {
    const onay = await kelimeyleOnayla({
      baslik: 'Tüm kermes verileri silinsin mi?',
      html:
        '<p><b>Bütün fişler ve bütün okutma kayıtları kalıcı olarak silinir. Bu işlem GERİ ALINAMAZ.</b></p>' +
        '<p>Stand listesi silinmez.</p><p>Onaylamak için aşağıya <b>SIFIRLA</b> yazın.</p>',
      kelime: 'SIFIRLA',
      onayMetni: 'Hepsini sil',
    })
    if (!onay) return
    setIslemde(true)
    const c = await kermesSifirla()
    setIslemde(false)
    if (!c.ok) return hataGoster(c.mesaj)
    await bilgi('Sıfırlandı', `${c.data.silinen_fis} fiş ve ${c.data.silinen_kayit} okutma kaydı silindi.`)
    yukle()
  }

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <KermesUst />
        {hata && <p className="bg-red-900/50 border border-red-700 text-red-200 rounded-lg p-3">{hata}</p>}

        <section className={kart}>
          <h2 className="text-xl font-bold mb-1">Fiş üret</h2>
          <p className="text-gray-400 mb-4">Her üretim EK fiş oluşturur. Kodlar rastgeledir (7 hane + kontrol basamağı), sıralı değildir.</p>

          {mevcut && (
            <div className="mb-4 text-gray-300">
              <p className="font-bold mb-1">Mevcut fişler</p>
              <ul className="grid sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {rapor.degerler.map((d) => (
                  <li key={d.deger} className="bg-gray-900/60 rounded-lg p-3">
                    <b className="text-white">{tl(d.deger)}</b>: {d.basilan} basılan · {d.satilan} satılan · {d.sayilan} sayılan
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-3 grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
            {DEGERLER.map((d) => (
              <label key={d} className="block">
                <span className="block text-gray-300 text-sm font-bold mb-1">{d} ₺ fiş adedi (en çok {ENCOK})</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min="0"
                  max={ENCOK}
                  className={`${girdiSinifi} h-14 text-xl`}
                  value={adetler[d]}
                  onChange={(e) => setAdetler((a) => ({ ...a, [d]: e.target.value }))}
                />
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3 mt-4">
            <button type="button" onClick={uret} disabled={!gecerli || uretiliyor || islemde} className={`${anaDugme} text-lg py-3`}>
              {uretiliyor ? 'Üretiliyor…' : 'Üret'}
            </button>
            <span className="text-gray-300">{gecerli ? `${toplamAdet} fiş · ${tl(toplamTl)}` : `Adetler 0 ile ${ENCOK} arasında olmalı, toplam en az 1.`}</span>
            <Link to="/kermes/yazdir" className={`${ikincilDugme} py-3 ml-auto`}>
              Fiş yazdır →
            </Link>
          </div>
        </section>

        <section className={kart}>
          <h2 className="text-xl font-bold mb-3">Standlar</h2>
          <form
            className="flex gap-2 mb-4"
            onSubmit={async (e) => {
              e.preventDefault()
              if (!yeniStand.trim()) return
              if (await standIslemi(() => standEkle(yeniStand))) setYeniStand('')
            }}
          >
            <input className={`${girdiSinifi} h-12`} placeholder="Yeni stand adı" value={yeniStand} onChange={(e) => setYeniStand(e.target.value)} maxLength={80} />
            <button type="submit" disabled={islemde || !yeniStand.trim()} className={`${anaDugme} shrink-0`}>
              Stand ekle
            </button>
          </form>

          {standlar.length === 0 ? (
            <p className="text-gray-500">Henüz stand yok. Sayım için en az bir aktif stand gerekir.</p>
          ) : (
            <ul className="divide-y divide-gray-700">
              {standlar.map((s) => (
                <li key={s.id} className="py-3 flex flex-wrap items-center gap-3">
                  {duzenlenen?.id === s.id ? (
                    <form
                      className="flex flex-1 gap-2"
                      onSubmit={async (e) => {
                        e.preventDefault()
                        if (await standIslemi(() => standGuncelle(s.id, { name: duzenlenen.ad.trim() }))) setDuzenlenen(null)
                      }}
                    >
                      <input autoFocus className={`${girdiSinifi} h-11`} value={duzenlenen.ad} onChange={(e) => setDuzenlenen({ id: s.id, ad: e.target.value })} maxLength={80} />
                      <button type="submit" disabled={islemde || !duzenlenen.ad.trim()} className={anaDugme}>
                        Kaydet
                      </button>
                      <button type="button" className={ikincilDugme} onClick={() => setDuzenlenen(null)}>
                        Vazgeç
                      </button>
                    </form>
                  ) : (
                    <>
                      <span className={`flex-1 text-lg ${s.active ? '' : 'text-gray-500 line-through'}`}>
                        {s.name} {!s.active && <em className="text-sm no-underline">(pasif)</em>}
                      </span>
                      <button type="button" className={ikincilDugme} onClick={() => setDuzenlenen({ id: s.id, ad: s.name })}>
                        Adı düzenle
                      </button>
                      <button type="button" disabled={islemde} className={ikincilDugme} onClick={() => standIslemi(() => standGuncelle(s.id, { active: !s.active }))}>
                        {s.active ? 'Pasif yap' : 'Aktif yap'}
                      </button>
                    </>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border-2 border-red-600 bg-red-950/40 p-6">
          <h2 className="text-xl font-bold text-red-300 mb-1">⚠ Tehlikeli bölge</h2>
          <p className="text-red-200 mb-4">
            Deneme fişlerini silip gerçek fişleri basmak ya da kermes bittikten sonra verileri temizlemek için. Tüm fişler ve okutma kayıtları kalıcı olarak silinir; stand listesi
            korunur.
          </p>
          <button type="button" onClick={sifirla} disabled={islemde || uretiliyor} className={`${tehlikeDugme} text-lg py-3 px-5`}>
            Tüm kermes verilerini sıfırla
          </button>
        </section>
      </div>
    </div>
  )
}
