import { useCallback, useEffect, useState } from 'react'
import KermesUst from '../components/KermesUst'
import { kermesRapor } from '../lib/kermesVeri'
import { csvAdi, degerCsv, degerlerToplami, standCsv, supheliCsv, tl, zamanYaz } from '../lib/kermes'
import { metinIndir } from '../lib/dosyaIndir'
import { ikincilDugme, kart } from '../lib/stil'

const KAYNAK_ADI = { okuyucu: 'USB okuyucu', kamera: 'Kamera', elle: 'Elle yazılan' }

// Dar ekranda kartlara, geniş ekranda tabloya dönüşen liste
function VeriListe({ sutunlar, satirlar, anahtar, bos }) {
  if (!satirlar.length) return <p className="text-gray-500 py-3">{bos}</p>
  return (
    <>
      <table className="hidden md:table w-full text-left">
        <thead>
          <tr className="text-gray-400 border-b border-gray-700">
            {sutunlar.map((s) => (
              <th key={s.ad} className={`py-2 pr-3 ${s.sag ? 'text-right' : ''}`}>
                {s.ad}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {satirlar.map((r, i) => (
            <tr key={anahtar(r, i)} className="border-b border-gray-800">
              {sutunlar.map((s) => (
                <td key={s.ad} className={`py-2 pr-3 ${s.sag ? 'text-right' : ''}`}>
                  {s.goster(r)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="md:hidden space-y-2">
        {satirlar.map((r, i) => (
          <li key={anahtar(r, i)} className="bg-gray-900/60 rounded-lg p-3 space-y-1">
            {sutunlar.map((s) => (
              <div key={s.ad} className="flex justify-between gap-3">
                <span className="text-gray-400">{s.ad}</span>
                <span className="text-right font-semibold break-all">{s.goster(r)}</span>
              </div>
            ))}
          </li>
        ))}
      </ul>
    </>
  )
}

function Kutu({ baslik, deger, alt, renk = 'text-white' }) {
  return (
    <div className="bg-gray-800 border border-gray-700 rounded-xl p-4">
      <p className="text-gray-400 text-sm font-bold">{baslik}</p>
      <p className={`text-3xl md:text-4xl font-extrabold ${renk}`}>{deger}</p>
      {alt && <p className="text-gray-400">{alt}</p>}
    </div>
  )
}

export default function KermesRapor() {
  const [rapor, setRapor] = useState(null)
  const [hata, setHata] = useState('')
  const [yukleniyor, setYukleniyor] = useState(false)
  const [otomatik, setOtomatik] = useState(false)

  const yukle = useCallback(async () => {
    setYukleniyor(true)
    const c = await kermesRapor()
    if (c.ok) {
      setRapor(c.data)
      setHata('')
    } else setHata(c.mesaj)
    setYukleniyor(false)
  }, [])

  useEffect(() => {
    yukle()
  }, [yukle])

  useEffect(() => {
    if (!otomatik) return undefined
    const z = setInterval(yukle, 30000)
    return () => clearInterval(z)
  }, [otomatik, yukle])

  const t = rapor ? degerlerToplami(rapor.degerler) : null

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        <KermesUst />

        <div className="flex flex-wrap items-center gap-3 mb-4">
          <button type="button" onClick={yukle} disabled={yukleniyor} className={`${ikincilDugme} py-3 disabled:opacity-50`}>
            {yukleniyor ? 'Yenileniyor…' : 'Yenile'}
          </button>
          <label className="flex items-center gap-2 text-gray-300 text-lg">
            <input type="checkbox" className="w-5 h-5" checked={otomatik} onChange={(e) => setOtomatik(e.target.checked)} />
            30 saniyede bir otomatik yenile
          </label>
          {rapor && <span className="text-gray-500 text-sm">Son güncelleme: {zamanYaz(rapor.zaman)}</span>}
        </div>

        {hata && <p className="bg-red-900/50 border border-red-700 text-red-200 rounded-lg p-3 mb-4">{hata}</p>}
        {!rapor && !hata && <p className="text-gray-400">Yükleniyor…</p>}

        {rapor && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <Kutu baslik="Kasa toplam satışı" deger={tl(rapor.kasa.toplam)} alt={`${rapor.kasa.adet} fiş`} renk="text-green-400" />
              <Kutu baslik="Sayılan (standlardan toplanan)" deger={tl(t.sayilan_tl)} alt={`${t.sayilan} fiş`} />
              <Kutu baslik="Harcanmamış (satıldı, sayılmadı)" deger={tl(rapor.harcanmamis.toplam)} alt={`${rapor.harcanmamis.adet} fiş`} renk="text-amber-300" />
              <Kutu
                baslik="Şüpheli okutma"
                deger={rapor.supheli_sayisi}
                alt="satılmamış fiş sayıma geldi"
                renk={rapor.supheli_sayisi > 0 ? 'text-red-400' : 'text-white'}
              />
            </div>

            <section className={kart}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-xl font-bold">Değere göre fişler</h2>
                <button type="button" className={`${ikincilDugme} py-2`} onClick={() => metinIndir(degerCsv(rapor.degerler), csvAdi('degerler'))}>
                  CSV indir
                </button>
              </div>
              <VeriListe
                bos="Veri yok."
                anahtar={(r) => r.deger}
                satirlar={[...rapor.degerler, { deger: 'Toplam', ...t, toplam: true }]}
                sutunlar={[
                  { ad: 'Değer', goster: (r) => (r.toplam ? <b>Toplam</b> : tl(r.deger)) },
                  { ad: 'Basılan', sag: true, goster: (r) => `${r.basilan} (${tl(r.basilan_tl)})` },
                  { ad: 'Satılan', sag: true, goster: (r) => `${r.satilan} (${tl(r.satilan_tl)})` },
                  { ad: 'Sayılan', sag: true, goster: (r) => `${r.sayilan} (${tl(r.sayilan_tl)})` },
                ]}
              />
            </section>

            <section className={kart}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-xl font-bold">Stand başına fiş ve ciro</h2>
                <button type="button" className={`${ikincilDugme} py-2`} onClick={() => metinIndir(standCsv(rapor.standlar), csvAdi('standlar'))}>
                  CSV indir
                </button>
              </div>
              <VeriListe
                bos="Henüz stand yok."
                anahtar={(r) => r.id}
                satirlar={rapor.standlar}
                sutunlar={[
                  { ad: 'Stand', goster: (r) => r.ad + (r.aktif ? '' : ' (pasif)') },
                  { ad: 'Fiş adedi', sag: true, goster: (r) => r.adet },
                  { ad: 'Ciro', sag: true, goster: (r) => tl(r.ciro) },
                ]}
              />
            </section>

            <section className={kart}>
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h2 className="text-xl font-bold">
                  Şüpheli okutmalar{' '}
                  <span className="text-gray-400 text-base font-normal">
                    (toplam {rapor.supheli_sayisi}
                    {rapor.supheli_sayisi > rapor.supheliler.length ? `, son ${rapor.supheliler.length} gösteriliyor` : ''})
                  </span>
                </h2>
                <button type="button" className={`${ikincilDugme} py-2`} onClick={() => metinIndir(supheliCsv(rapor.supheliler), csvAdi('supheli'))}>
                  CSV indir
                </button>
              </div>
              <VeriListe
                bos="Şüpheli okutma yok."
                anahtar={(r, i) => `${r.kod}-${r.zaman}-${i}`}
                satirlar={rapor.supheliler}
                sutunlar={[
                  { ad: 'Zaman', goster: (r) => zamanYaz(r.zaman) },
                  { ad: 'Fiş', goster: (r) => <span className="font-mono">{r.kod}</span> },
                  { ad: 'Stand', goster: (r) => r.stand ?? '-' },
                  { ad: 'Kullanıcı', goster: (r) => r.kullanici ?? '-' },
                  { ad: 'Kaynak', goster: (r) => KAYNAK_ADI[r.kaynak] ?? r.kaynak },
                ]}
              />
            </section>

            <section className={kart}>
              <h2 className="text-xl font-bold mb-3">Kaynağa göre okutma sayıları</h2>
              <VeriListe
                bos="Veri yok."
                anahtar={(r) => r.kaynak}
                satirlar={Object.entries(rapor.kaynaklar).map(([kaynak, v]) => ({ kaynak, ...v }))}
                sutunlar={[
                  { ad: 'Kaynak', goster: (r) => KAYNAK_ADI[r.kaynak] ?? r.kaynak },
                  { ad: 'Toplam okutma', sag: true, goster: (r) => r.toplam },
                  { ad: 'Başarılı', sag: true, goster: (r) => r.basarili },
                ]}
              />
            </section>
          </div>
        )}
      </div>
    </div>
  )
}
