import { useCallback, useEffect, useRef, useState } from 'react'
import { AG_HATASI_MESAJI, kodDogrula, siraliKuyruk, sonucMesaji, sonucTuru } from './kermes'
import { bip, hataSesi, supheliSesi, titret, titretHata, titretOk, uyariSesi } from './kermesSes'

// Kasa ve Sayım için ortak okutma mantığı.
//  - Yerel doğrulama (biçim + Luhn): geçersizse sunucuya GİTMEDEN "okuma hatası/geçersiz numara" gösterilir.
//  - Geçerli kodlar SIRALI kuyruğa girer (sıra bozulmaz, ekleme beklemez).
//  - Ağ hatası/zaman aşımı: SESSİZCE kuyruğa atılmaz; büyük kırmızı "OKUTULAMADI, tekrar okut" şeridi + hata sesi.
//    İşlem sunucuya ulaşmış olabileceğinden kod "belirsiz" listesine alınır (aşağıya bak).
// Parametreler:
//   islem(kod, kaynak, ek) -> kermesVeri sonucu   tur: 'sat' | 'say'
//   onSonuc(json, { kod, kaynak, ek, belirsizdi }) : sunucu cevabı geldiğinde (başarı ve hata dahil)
//   onHata(kod, ek) : bağlantı hatası/zaman aşımı (sunucu cevabı yok)
//   kurtar(json) -> boolean : belirsiz bir kod için gelen "zaten ..." cevabı aslında bizim önceki isteğimiz mi?
export function useKermesTarama({ islem, tur, onSonuc, kurtar, onHata }) {
  const [serit, setSerit] = useState(null)
  const [bekleyen, setBekleyen] = useState(0)
  const belirsiz = useRef(new Set())
  const guncel = useRef({})
  const kuyruk = useRef(null)

  useEffect(() => {
    guncel.current = { islem, tur, onSonuc, kurtar, onHata }
  })

  const sesVeTitresim = useCallback((t, sonuc) => {
    if (sonuc === 'supheli') {
      supheliSesi()
      titret([300, 100, 300, 100, 300])
    } else if (t === 'ok') {
      bip()
      titretOk()
    } else if (t === 'uyari') {
      uyariSesi()
      titretHata()
    } else {
      hataSesi()
      titretHata()
    }
  }, [])

  if (!kuyruk.current) {
    kuyruk.current = siraliKuyruk(async ({ kod, kaynak, ek }) => {
      const { islem: yap, tur: islemTuru, onSonuc: son, kurtar: kurt, onHata: hata } = guncel.current
      const c = await yap(kod, kaynak, ek)
      if (!c.ok) {
        if (c.ag) belirsiz.current.add(kod)
        const [baslik, ayrinti] = c.ag ? AG_HATASI_MESAJI : ['İŞLEM YAPILAMADI', c.mesaj]
        setSerit({ tur: 'hata', baslik, ayrinti, kod })
        sesVeTitresim('hata')
        hata?.(kod, ek) // sunucu cevabı gelmedi: çağıran, kodu "işlemde" listesinden çıkarsın
        return
      }
      let json = c.data
      const belirsizdi = belirsiz.current.has(kod)
      let ek2 = ''
      if (belirsizdi && json.sonuc !== 'ok') {
        if (kurt?.(json)) {
          json = { ...json, sonuc: 'ok' } // önceki (cevabı gelmeyen) isteğimiz işlenmiş
          ek2 = 'Önceki deneme sunucuya ulaşmıştı; fiş şimdi kaydedildi.'
        } else {
          ek2 = 'Önceki deneme sunucuya ulaşmış olabilir.'
        }
      }
      if (json.sonuc === 'ok' || belirsizdi) belirsiz.current.delete(kod)
      const turu = sonucTuru(json.sonuc, islemTuru)
      setSerit({ tur: turu, ...sonucMesaji(json.sonuc, { islem: islemTuru, deger: json.deger }), ek: ek2, kod })
      sesVeTitresim(turu, json.sonuc)
      son?.(json, { kod, kaynak, ek, belirsizdi })
    }, setBekleyen)
  }

  const tara = useCallback(
    (metin, kaynak, ek) => {
      const d = kodDogrula(metin)
      if (!d.gecerli) {
        setSerit({ tur: 'hata', ...sonucMesaji(d.sonuc), kod: d.kod.slice(0, 32) })
        sesVeTitresim('hata')
        return
      }
      kuyruk.current.ekle({ kod: d.kod, kaynak, ek })
    },
    [sesVeTitresim]
  )

  return { serit, setSerit, bekleyen, tara }
}
