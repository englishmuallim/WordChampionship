import { useEffect, useRef, useState } from 'react'
import KermesUst from '../components/KermesUst'
import KermesTara from '../components/KermesTara'
import TaramaSeridi from '../components/TaramaSeridi'
import SesDugmesi from '../components/SesDugmesi'
import { useKermesTarama } from '../lib/useKermesTarama'
import { kermesGeriAlSay, kermesRapor, kermesSay } from '../lib/kermesVeri'
import { kodDogrula, listeToplami, listedeMi, sonucMesaji, sonucTuru, TEKRAR_MESAJLARI, tl } from '../lib/kermes'
import { yumusakUyari } from '../lib/kermesSes'
import { onayla } from '../lib/kermesUyari'
import { girdiSinifi, ikincilDugme } from '../lib/stil'

const STAND_ANAHTARI = 'kermes.sayim.stand'

// Sayım: önce stand seçilir; okutulan fiş sold → redeemed. Satılmamış fiş ŞÜPHELİ sayılır, durumu değişmez.
export default function KermesSayim() {
  const tara = useRef(null)
  const [standlar, setStandlar] = useState([])
  const [standId, setStandId] = useState(() => localStorage.getItem(STAND_ANAHTARI) ?? '')
  const [ozet, setOzet] = useState({ adet: 0, toplam: 0 }) // seçili standın sunucudaki toplamı
  const [oturum, setOturum] = useState([]) // bu oturumda sayılanlar: { kod, deger, standId }
  const [yukleme, setYukleme] = useState(true)
  const [hata, setHata] = useState('')
  const [geriAliniyor, setGeriAliniyor] = useState(false)
  const standRef = useRef('')
  // Bu oturumda, seçili standda sayılan (ya da cevabı beklenen) kodlar: "stand|kod". Tekrar okutulursa sunucuya sorulmaz.
  const sayilanlar = useRef(new Set())

  async function standlariYukle() {
    const c = await kermesRapor()
    if (!c.ok) setHata(c.mesaj)
    else {
      setHata('')
      const aktif = c.data.standlar.filter((s) => s.aktif)
      setStandlar(aktif)
      setStandId((onceki) => (aktif.some((s) => s.id === onceki) ? onceki : ''))
    }
    setYukleme(false)
  }
  useEffect(() => {
    standlariYukle()
  }, [])

  // Stand değişince (ve ilk yüklemede) o standın güncel adet/toplamını göster
  useEffect(() => {
    standRef.current = standId
    if (standId) localStorage.setItem(STAND_ANAHTARI, standId)
    const s = standlar.find((x) => x.id === standId)
    setOzet(s ? { adet: Number(s.adet), toplam: Number(s.ciro) } : { adet: 0, toplam: 0 })
  }, [standId, standlar])

  const { serit, setSerit, bekleyen, tara: okut } = useKermesTarama({
    tur: 'say',
    islem: (kod, kaynak, ek) => kermesSay(kod, ek.standId, kaynak),
    onHata: (kod, ek) => sayilanlar.current.delete(`${ek.standId}|${kod}`),
    onSonuc: (json, { kod, ek }) => {
      if (json.sonuc !== 'ok') sayilanlar.current.delete(`${ek.standId}|${kod}`) // başka standda/oturumda sayılmış olabilir
      if (json.stand && ek.standId === standRef.current) setOzet({ adet: Number(json.stand.adet), toplam: Number(json.stand.toplam) })
      if (json.sonuc === 'ok') setOturum((l) => [...l, { kod: json.kod, deger: json.deger, standId: ek.standId }])
    },
  })

  // Okutma girişi: bu oturumda bu standda zaten sayılmış fiş tekrar okutulursa sunucuya sorulmaz (sarı bilgi).
  // Başka standda ya da önceki oturumda sayılmış fiş sunucuya gider ve eski "ZATEN SAYILDI" davranışı korunur.
  function okutGiris(metin, kaynak) {
    const d = kodDogrula(metin)
    if (d.gecerli) {
      const anahtar = `${standId}|${d.kod}`
      if (listedeMi(sayilanlar.current, anahtar)) {
        setSerit({ tur: 'uyari', ...TEKRAR_MESAJLARI.say, kod: d.kod })
        yumusakUyari()
        return
      }
      sayilanlar.current.add(anahtar)
    }
    okut(metin, kaynak, { standId })
  }

  async function sonuGeriAl() {
    const son = oturum.at(-1)
    if (!son || bekleyen > 0 || geriAliniyor) return
    setGeriAliniyor(true)
    const onay = await onayla({
      baslik: 'Son sayım geri alınsın mı?',
      html: `<b>${son.kod}</b> (${tl(son.deger)}) sayımı geri alınacak.<br/><small>Bu pencere açıkken okutma yapmayın.</small>`,
      onayMetni: 'Geri al',
      tehlike: true,
    })
    if (onay) {
      const c = await kermesGeriAlSay(son.kod, 'elle')
      if (!c.ok) setSerit({ tur: 'hata', baslik: 'GERİ ALINAMADI', ayrinti: c.mesaj, kod: son.kod })
      else {
        const t = sonucTuru(c.data.sonuc, 'geriSay')
        setSerit({ tur: t === 'ok' ? 'bilgi' : t, ...sonucMesaji(c.data.sonuc, { islem: 'geriSay', deger: c.data.deger }), kod: son.kod })
        if (c.data.sonuc === 'ok') {
          setOturum((l) => l.filter((f) => f.kod !== son.kod))
          sayilanlar.current.delete(`${son.standId}|${son.kod}`)
          if (c.data.stand && son.standId === standRef.current) setOzet({ adet: Number(c.data.stand.adet), toplam: Number(c.data.stand.toplam) })
        }
      }
    }
    setGeriAliniyor(false)
    tara.current?.odakla()
  }

  const secili = standlar.find((s) => s.id === standId)

  return (
    <div className="min-h-screen p-4 md:p-8">
      <div className="max-w-6xl mx-auto">
        <KermesUst sagTaraf={<SesDugmesi sonra={() => tara.current?.odakla()} />} />

        {hata && <p className="bg-red-900/50 border border-red-700 text-red-200 rounded-lg p-3 mb-4">{hata}</p>}

        <div className="grid gap-5 lg:grid-cols-2">
          <div className="space-y-4">
            <div>
              <label className="block text-gray-300 text-sm font-bold mb-1" htmlFor="stand-sec">
                Stand
              </label>
              <select
                id="stand-sec"
                value={standId}
                onChange={(e) => {
                  setStandId(e.target.value)
                  tara.current?.odakla()
                }}
                className={`${girdiSinifi} h-14 text-xl`}
              >
                <option value="">{yukleme ? 'Yükleniyor…' : 'Stand seçin…'}</option>
                {standlar.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.ad}
                  </option>
                ))}
              </select>
              {!yukleme && standlar.length === 0 && !hata && (
                <p className="text-amber-300 mt-2">Aktif stand yok. Yönetici "Fiş Üret" sekmesinden stand eklemeli.</p>
              )}
            </div>

            {secili ? (
              <>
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
              </>
            ) : (
              <p className="rounded-2xl border-4 border-dashed border-gray-600 p-8 text-center text-xl text-gray-400">
                Sayıma başlamak için önce stand seçin.
              </p>
            )}
          </div>

          <section className="bg-gray-800 border border-gray-700 rounded-2xl p-4 md:p-6 self-start">
            <h2 className="text-gray-400 font-bold">{secili ? secili.ad : 'Stand'}</h2>
            <p className="text-5xl md:text-6xl font-extrabold text-green-400">{tl(ozet.toplam)}</p>
            <p className="text-2xl text-gray-200">{ozet.adet} fiş sayıldı</p>
            <p className="text-gray-400 mt-4">
              Bu oturumda sayılan: <b className="text-white">{oturum.length}</b> fiş · <b className="text-white">{tl(listeToplami(oturum))}</b>
              {bekleyen > 0 && <span className="text-amber-300"> · İşleniyor: {bekleyen}</span>}
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
