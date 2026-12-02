import { useRef, useState } from 'react'
import KermesUst from '../components/KermesUst'
import KermesTara from '../components/KermesTara'
import TaramaSeridi from '../components/TaramaSeridi'
import SesDugmesi from '../components/SesDugmesi'
import { useKermesTarama } from '../lib/useKermesTarama'
import { kermesGeriAlSat, kermesSat } from '../lib/kermesVeri'
import { kodDogrula, listeToplami, listedeMi, sonucMesaji, sonucTuru, TEKRAR_MESAJLARI, tl } from '../lib/kermes'
import { yumusakUyari } from '../lib/kermesSes'
import { onayla } from '../lib/kermesUyari'
import { ikincilDugme } from '../lib/stil'

// Kasa: okutulan fiş printed → sold. "Yeni müşteri" yalnızca ekrandaki listeyi sıfırlar (veritabanına dokunmaz).
export default function KermesKasa() {
  const tara = useRef(null)
  const [musteri, setMusteri] = useState([]) // mevcut müşterinin fişleri: { kod, deger }
  const [oturum, setOturum] = useState([]) // bu oturumda satılan tüm fişler (geri alma ve sayaç için)
  const [geriAliniyor, setGeriAliniyor] = useState(false)
  // Mevcut müşterinin fiş kodları (liste + sunucuya gönderilmiş, cevabı beklenenler). Aynı fiş tekrar okutulursa sunucuya sorulmaz.
  const musteriKodlari = useRef(new Set())

  const { serit, setSerit, bekleyen, tara: okut } = useKermesTarama({
    tur: 'sat',
    islem: (kod, kaynak) => kermesSat(kod, kaynak),
    // Belirsiz kodda "zaten satıldı" cevabı son 2 dakika içindeki satışsa, bizim cevabı gelmeyen önceki isteğimizdir.
    kurtar: (json) => json.sonuc === 'zaten_satildi' && Date.now() - new Date(json.satis_zamani).getTime() < 120000,
    onHata: (kod) => musteriKodlari.current.delete(kod), // bağlantı hatası: fiş işlenmedi, tekrar okutulabilsin
    onSonuc: (json, { kod }) => {
      if (json.sonuc !== 'ok') {
        musteriKodlari.current.delete(kod) // başka müşteriden kalmış olabilir: kırmızı şerit gösterildi, listede değil
        return
      }
      const fis = { kod: json.kod, deger: json.deger }
      setMusteri((l) => [...l, fis])
      setOturum((l) => [...l, fis])
    },
  })

  // Okutma girişi (okuyucu, elle ve kamera): bu müşterinin listesindeki fiş tekrar okutulursa sunucuya sorulmaz,
  // sakin bir uyarı gösterilir. Listede olmayan ama sunucuda "zaten satılmış" çıkan fiş eskisi gibi KIRMIZI kalır.
  function okutGiris(metin, kaynak) {
    const d = kodDogrula(metin)
    if (d.gecerli) {
      if (listedeMi(musteriKodlari.current, d.kod)) {
        setSerit({ tur: 'uyari', ...TEKRAR_MESAJLARI.sat, kod: d.kod })
        yumusakUyari()
        return
      }
      musteriKodlari.current.add(d.kod)
    }
    okut(metin, kaynak)
  }

  async function sonuGeriAl() {
    const son = oturum.at(-1)
    if (!son || bekleyen > 0 || geriAliniyor) return
    setGeriAliniyor(true)
    const onay = await onayla({
      baslik: 'Son okutma geri alınsın mı?',
      html: `<b>${son.kod}</b> (${tl(son.deger)}) satışı geri alınacak.<br/><small>Bu pencere açıkken okutma yapmayın.</small>`,
      onayMetni: 'Geri al',
      tehlike: true,
    })
    if (onay) {
      const c = await kermesGeriAlSat(son.kod, 'elle')
      if (!c.ok) setSerit({ tur: 'hata', baslik: 'GERİ ALINAMADI', ayrinti: c.mesaj, kod: son.kod })
      else {
        const t = sonucTuru(c.data.sonuc, 'geriSat')
        setSerit({ tur: t === 'ok' ? 'bilgi' : t, ...sonucMesaji(c.data.sonuc, { islem: 'geriSat', deger: c.data.deger }), kod: son.kod })
        if (c.data.sonuc === 'ok') {
          setOturum((l) => l.filter((f) => f.kod !== son.kod))
          setMusteri((l) => l.filter((f) => f.kod !== son.kod))
          musteriKodlari.current.delete(son.kod)
        }
      }
    }
    setGeriAliniyor(false)
    tara.current?.odakla()
  }

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        <KermesUst sagTaraf={<SesDugmesi sonra={() => tara.current?.odakla()} />} />

        <div className="flex flex-wrap gap-x-6 gap-y-1 text-gray-300 mb-4 text-lg">
          <span>
            Bu oturumda satılan: <b className="text-white">{oturum.length}</b> fiş
          </span>
          <span>
            Toplam: <b className="text-white">{tl(listeToplami(oturum))}</b>
          </span>
          {bekleyen > 0 && <span className="text-amber-300">İşleniyor: {bekleyen}</span>}
        </div>

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <KermesTara ref={tara} onScan={okutGiris} />
            <TaramaSeridi serit={serit} />
            <button
              type="button"
              onClick={sonuGeriAl}
              disabled={!oturum.length || bekleyen > 0 || geriAliniyor}
              className={`${ikincilDugme} w-full py-4 text-lg disabled:opacity-40`}
            >
              Son okutmayı geri al
            </button>
          </div>

          <section className="bg-gray-800 border border-gray-700 rounded-2xl p-4 md:p-6">
            <div className="flex items-end justify-between gap-3 mb-3">
              <div>
                <h2 className="text-gray-400 font-bold">Mevcut müşteri</h2>
                <p className="text-5xl md:text-6xl font-extrabold text-green-400">{tl(listeToplami(musteri))}</p>
                <p className="text-gray-400">{musteri.length} fiş</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMusteri([])
                  musteriKodlari.current.clear() // yeni müşteri: aynı fiş tekrar okutulursa kırmızı uyarı çıkar
                  tara.current?.odakla()
                }}
                className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-lg rounded-xl px-5 py-4"
              >
                Yeni müşteri
              </button>
            </div>
            {musteri.length === 0 ? (
              <p className="text-gray-500 py-6 text-center">Henüz fiş yok.</p>
            ) : (
              <ul className="divide-y divide-gray-700 max-h-[50vh] overflow-y-auto">
                {[...musteri].reverse().map((f) => (
                  <li key={f.kod} className="flex justify-between py-2 text-xl">
                    <span className="font-mono text-gray-300 tracking-wider">{f.kod}</span>
                    <b>{tl(f.deger)}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  )
}
