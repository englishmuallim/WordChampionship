import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  luhnGecerli, kodTemizle, kodDogrula, kodIpucu, kaynakBelirle, sonucTuru, sonucMesaji, siraliKuyruk, zamanAsimli,
  ZamanAsimiHatasi, listeToplami, degerlerToplami, fisleriSirala, sayfaSayisi, sayfalaraBol, barkodCubuklari,
  standCsv, supheliCsv, degerCsv, ciftOkumaKoruyucu, kameraKodu, kameraGuvenliMi, kameraHataMesaji, kameraKisitlari, KAMERA_BEKLEME_MS, KAMERA_ARALIK_MS, kirpmaBolgesi, listedeMi, TEKRAR_MESAJLARI, KAMERA_CERCEVE_GENISLIK_ORANI, KAMERA_CERCEVE_EN_BOY, merkezdeMi, kodlarTamMi, degerAdetleri, kodlarCsv, kodDosyaAdi, kodListesiAyristir, haricTut, DEGERLER, DEGER_RENKLERI, tl, OKUL_ADI, OKUL_ADI_SATIRLARI,
} from '../src/lib/kermes.js'

// SQL tarafıyla aynı Luhn: 7 hane + kontrol basamağı
function luhnEkle(govde) {
  for (let k = 0; k < 10; k++) if (luhnGecerli(govde + k)) return govde + k
}

test('Luhn: bilinen örnek ve tek hane hatası', () => {
  assert.equal(luhnGecerli('79927398713'), true)
  assert.equal(luhnGecerli('79927398714'), false)
  assert.equal(luhnGecerli('abc'), false)
  assert.equal(luhnGecerli(''), false)
  assert.equal(luhnEkle('7992739871'), '79927398713')
})

test('D6 testlerinde kullanılan sabit kodlar Luhn geçerli', () => {
  for (const k of ['99997777', '99997785', '99997793']) assert.equal(luhnGecerli(k), true)
})

test('kodDogrula: boşluk temizlenir, biçim ve kontrol basamağı ayrı sonuç verir', () => {
  const iyi = luhnEkle('1234567')
  assert.deepEqual(kodDogrula(` ${iyi}\r\n`), { gecerli: true, kod: iyi, sonuc: null })
  assert.equal(kodDogrula('1234567').sonuc, 'gecersiz_format')
  assert.equal(kodDogrula('ABC12345').sonuc, 'gecersiz_format')
  assert.equal(kodDogrula('').sonuc, 'gecersiz_format')
  assert.equal(kodDogrula(null).sonuc, 'gecersiz_format')
  const kotu = iyi.slice(0, 7) + ((Number(iyi[7]) + 1) % 10)
  assert.equal(kodDogrula(kotu).sonuc, 'okuma_hatasi')
  assert.equal(kodTemizle('12 34\t56'), '123456')
})

test('kodIpucu', () => {
  const iyi = luhnEkle('7654321')
  assert.equal(kodIpucu(''), '')
  assert.equal(kodIpucu('123'), '')
  assert.match(kodIpucu('12a'), /rakam/)
  assert.match(kodIpucu('123456789'), /8 haneli/)
  assert.match(kodIpucu(iyi.slice(0, 7) + ((Number(iyi[7]) + 1) % 10)), /Okuma hatası/)
  assert.equal(kodIpucu(iyi), '')
})

test('kaynakBelirle: hızlı vuruş okuyucu, yavaş ya da az vuruş elle', () => {
  const hizli = Array.from({ length: 8 }, (_, i) => 1000 + i * 12)
  const yavas = Array.from({ length: 8 }, (_, i) => 1000 + i * 220)
  assert.equal(kaynakBelirle(hizli), 'okuyucu')
  assert.equal(kaynakBelirle(yavas), 'elle')
  assert.equal(kaynakBelirle([]), 'elle') // yapıştırma: tuş yok
  assert.equal(kaynakBelirle([1, 2, 3]), 'elle')
})

test('sonucTuru ve mesajlar', () => {
  assert.equal(sonucTuru('ok', 'sat'), 'ok')
  assert.equal(sonucTuru('zaten_satildi', 'sat'), 'hata')
  assert.equal(sonucTuru('zaten_sayildi', 'sat'), 'hata')
  assert.equal(sonucTuru('zaten_sayildi', 'say'), 'uyari')
  assert.equal(sonucTuru('supheli', 'say'), 'hata')
  assert.equal(sonucTuru('okuma_hatasi', 'say'), 'hata')
  assert.equal(sonucTuru('sure_doldu', 'geriSat'), 'uyari')
  assert.match(sonucMesaji('ok', { islem: 'sat', deger: 10 }).baslik, /SATILDI 10/)
  assert.match(sonucMesaji('supheli', { islem: 'say' }).baslik, /ŞÜPHELİ: bu fiş satılmamış/)
  assert.match(sonucMesaji('okuma_hatasi').baslik, /OKUMA HATASI/)
  assert.match(sonucMesaji('zaten_satildi', { islem: 'sat' }).baslik, /ZATEN SATILMIŞ/)
  assert.match(sonucMesaji('sure_doldu').ayrinti, /10 dakika/)
  assert.match(sonucMesaji('???').baslik, /BEKLENMEYEN/)
})

test('siraliKuyruk: sıra korunur, ekleme beklemez, hata kuyruğu durdurmaz', async () => {
  const sirasi = []
  const sayilar = []
  const k = siraliKuyruk(async (o) => {
    if (o === 'hata') throw new Error('x')
    await new Promise((r) => setTimeout(r, o === 'yavas' ? 30 : 1))
    sirasi.push(o)
  }, (n) => sayilar.push(n))
  const p = ['yavas', 'hata', 'hizli', 'son'].map((o) => k.ekle(o))
  assert.equal(k.sayi(), 4) // ekleme anında döndü
  await Promise.all(p)
  assert.deepEqual(sirasi, ['yavas', 'hizli', 'son'])
  assert.equal(k.sayi(), 0)
  assert.equal(Math.max(...sayilar), 4)
})

test('zamanAsimli: süre dolarsa iptal eder, zamanında biterse sonucu verir', async () => {
  let iptalEdildi = false
  await assert.rejects(
    zamanAsimli((signal) => new Promise(() => signal.addEventListener('abort', () => (iptalEdildi = true))), 20),
    ZamanAsimiHatasi
  )
  assert.equal(iptalEdildi, true)
  assert.equal(await zamanAsimli(async () => 42, 50), 42)
})

test('toplamlar', () => {
  assert.equal(listeToplami([{ deger: 5 }, { deger: 20 }, { deger: 10 }]), 35)
  assert.equal(listeToplami([]), 0)
  const t = degerlerToplami([
    { deger: 5, basilan: 10, satilan: 6, sayilan: 4, basilan_tl: 50, satilan_tl: 30, sayilan_tl: 20 },
    { deger: 10, basilan: 5, satilan: 5, sayilan: 1, basilan_tl: 50, satilan_tl: 50, sayilan_tl: 10 },
  ])
  assert.deepEqual(t, { basilan: 15, satilan: 11, sayilan: 5, basilan_tl: 100, satilan_tl: 80, sayilan_tl: 30 })
  assert.equal(tl(1250).replace(/\s/g, ' '), '1.250 ₺')
})

test('sayfalama: 24 fiş / sayfa, başlangıç ve sayfa sayısı', () => {
  const fisler = fisleriSirala(
    Array.from({ length: 60 }, (_, i) => ({ code: String(10000000 + i), denomination: [20, 5, 10][i % 3] }))
  )
  assert.equal(fisler[0].denomination, 5)
  assert.equal(fisler.at(-1).denomination, 20)
  assert.equal(sayfaSayisi(60), 3)
  assert.equal(sayfaSayisi(48), 2)
  assert.deepEqual(sayfalaraBol(fisler).map((s) => s.length), [24, 24, 12])
  assert.deepEqual(sayfalaraBol(fisler, { kacSayfa: 1 }).map((s) => s.length), [24])
  assert.deepEqual(sayfalaraBol(fisler, { baslaSayfa: 2, kacSayfa: 5 }).map((s) => s.length), [24, 12])
  assert.deepEqual(sayfalaraBol(fisler, { baslaSayfa: 9 }), [])
  assert.equal(sayfalaraBol(fisler, { baslaSayfa: 3, kacSayfa: 1 })[0][0].code, fisler[48].code)
})

test('barkod: 8 haneli sayı Code128-C, 79 modül, çubuklar sınırlar içinde ve çakışmaz', () => {
  const { modul, cubuklar } = barkodCubuklari('99997777')
  assert.equal(modul, 79)
  assert.deepEqual(cubuklar[0], [0, 2]) // Start C: 11010011100
  let onceki = -1
  for (const [x, w] of cubuklar) {
    assert.ok(x > onceki && w >= 1 && x + w <= modul)
    onceki = x + w
  }
  // Stop deseni (13 modül) 1100011101011 ile biter: son çubuk son modülde biter
  const [x, w] = cubuklar.at(-1)
  assert.equal(x + w, modul)
})

test('CSV: stand ve şüpheli liste', () => {
  const s = standCsv([{ ad: 'Çay Evi', aktif: true, adet: 12, ciro: 140 }, { ad: '=kötü', aktif: false, adet: 0, ciro: 0 }])
  assert.ok(s.startsWith('﻿Stand;Durum;Fiş adedi;Ciro (₺)\r\n'))
  assert.ok(s.includes('Çay Evi;Aktif;12;140\r\n'))
  assert.ok(s.includes("'=kötü;Pasif;0;0"))
  const h = supheliCsv([{ zaman: '2026-12-04T10:00:00Z', kod: '99997777', stand: null, kullanici: 'Ali', kaynak: 'elle' }])
  assert.ok(h.includes(';99997777;;Ali;elle'))
})

test('okul adı sabiti', () => {
  assert.equal(OKUL_ADI, 'Boyacı Mahmut Ziylan İmam Hatip Ortaokulu')
  assert.deepEqual(OKUL_ADI_SATIRLARI, ['Boyacı Mahmut Ziylan', 'İmam Hatip Ortaokulu'])
})

test('değerler: 5, 10, 20, 50, 100; her değerin ayrı rengi var', () => {
  assert.deepEqual(DEGERLER, [5, 10, 20, 50, 100])
  const renkler = DEGERLER.map((d) => DEGER_RENKLERI[d])
  assert.ok(renkler.every((r) => /^#[0-9a-f]{6}$/.test(r)))
  assert.equal(new Set(renkler).size, 5)
  assert.equal(tl(50).replace(/\s/g, ' '), '50 ₺')
  assert.equal(tl(100).replace(/\s/g, ' '), '100 ₺')
})

test('fişler değere göre sıralanır: 5, 10, 20, 50, 100', () => {
  const fisler = [100, 5, 50, 20, 10].map((d, i) => ({ code: `1000000${i}`, denomination: d }))
  assert.deepEqual(fisleriSirala(fisler).map((f) => f.denomination), [5, 10, 20, 50, 100])
})

test('toplamlar ve CSV: 5 değer satırı + toplam', () => {
  const deger = (d, b, s, y) => ({ deger: d, basilan: b, satilan: s, sayilan: y, basilan_tl: b * d, satilan_tl: s * d, sayilan_tl: y * d })
  const liste = [deger(5, 10, 6, 4), deger(10, 5, 5, 1), deger(20, 2, 1, 1), deger(50, 4, 3, 2), deger(100, 3, 2, 1)]
  const t = degerlerToplami(liste)
  assert.equal(t.basilan, 24)
  assert.equal(t.satilan, 17)
  assert.equal(t.satilan_tl, 30 + 50 + 20 + 150 + 200)
  assert.equal(t.sayilan_tl, 20 + 10 + 20 + 100 + 100)
  const c = degerCsv(liste)
  const satirlar = c.split('\r\n').filter(Boolean)
  assert.equal(satirlar.length, 1 + 5 + 1)
  assert.ok(satirlar[4].startsWith('50 ₺;4;3;2;200;150;100'))
  assert.ok(satirlar[5].startsWith('100 ₺;3;2;1;300;200;100'))
  assert.ok(satirlar[6].startsWith('Toplam;24;17;9'))
})

test('çift okuma koruyucu: aynı kod 3 sn içinde yok sayılır, süre dolunca ve başka kod için geçer', () => {
  const k = ciftOkumaKoruyucu()
  assert.equal(KAMERA_BEKLEME_MS, 3000)
  assert.equal(k.gec('99997777', 1000), true) // ilk okuma
  assert.equal(k.gec('99997777', 1100), false) // saniyede birkaç kez yakalama
  assert.equal(k.gec('99997777', 2900), false)
  assert.equal(k.gec('99997785', 1200), true) // başka kod etkilenmez
  assert.equal(k.gec('99997777', 3999), false) // yok sayılanlar süreyi UZATMAZ: ilk işlenenden (1000) 3 sn
  assert.equal(k.gec('99997777', 4000), true) // süre doldu
  assert.equal(k.gec('99997777', 4500), false) // yeni pencere 4000'den başladı
  k.sifirla()
  assert.equal(k.gec('99997777', 4600), true)
})

test('çift okuma koruyucu: özel bekleme süresi', () => {
  const k = ciftOkumaKoruyucu(500)
  assert.equal(k.gec('a', 0), true)
  assert.equal(k.gec('a', 499), false)
  assert.equal(k.gec('a', 500), true)
})

test('kameraKodu: yalnızca geçerli 8 haneli Luhn kodu; yanlış okuma null', () => {
  assert.equal(kameraKodu('99997777'), '99997777')
  assert.equal(kameraKodu(' 99997777\n'), '99997777')
  assert.equal(kameraKodu('99997778'), null) // Luhn tutmuyor
  assert.equal(kameraKodu('1234567'), null) // 7 hane
  assert.equal(kameraKodu('123456789'), null) // 9 hane
  assert.equal(kameraKodu('ABCDEFGH'), null)
  assert.equal(kameraKodu(''), null)
  assert.equal(kameraKodu(undefined), null)
})

test('kamera: güvenli bağlantı kuralı (https ya da localhost)', () => {
  assert.equal(kameraGuvenliMi({ isSecureContext: true, hostname: 'kermes.okul.org' }), true)
  assert.equal(kameraGuvenliMi({ isSecureContext: false, hostname: 'localhost' }), true)
  assert.equal(kameraGuvenliMi({ isSecureContext: false, hostname: '127.0.0.1' }), true)
  assert.equal(kameraGuvenliMi({ isSecureContext: false, hostname: '192.168.1.20' }), false)
})

test('kamera hata mesajları Türkçe ve doğru eşlenir', () => {
  assert.equal(kameraHataMesaji({ name: 'NotAllowedError' }), 'Kamera izni verilmedi. Tarayıcı ayarlarından bu site için kamerayı etkinleştir.')
  assert.equal(kameraHataMesaji({ name: 'NotAllowedError' }, { guvenli: false }), 'Kamera yalnızca güvenli bağlantıda (https) çalışır.')
  assert.equal(kameraHataMesaji(null, { guvenli: false }), 'Kamera yalnızca güvenli bağlantıda (https) çalışır.')
  assert.match(kameraHataMesaji({ name: 'NotFoundError' }), /Kamera bulunamadı/)
  assert.match(kameraHataMesaji({ name: 'NotReadableError' }), /aşka bir uygulama/)
  assert.match(kameraHataMesaji(null, { mediaDevicesVar: false }), /desteklemiyor/)
  assert.match(kameraHataMesaji(new Error('x')), /Kamera açılamadı/)
})

test('kamera kısıtları: arka kamera tercihi, 1280x720, kayıtlı kamera varsa tam eşleşme; ~10 deneme/sn', () => {
  const v = kameraKisitlari().video
  assert.deepEqual(v.facingMode, { ideal: 'environment' })
  assert.deepEqual([v.width.ideal, v.height.ideal], [1280, 720])
  assert.equal(v.deviceId, undefined)
  const w = kameraKisitlari('abc').video
  assert.deepEqual(w.deviceId, { exact: 'abc' })
  assert.equal(w.facingMode, undefined)
  assert.equal(kameraKisitlari().audio, false)
  assert.equal(1000 / KAMERA_ARALIK_MS, 10)
})

const yakin = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ~ ${b}`)

test('kırpma bölgesi: yatay video (1280x720) 16:9 kutuda (560x315): çerçeve ortada, genişliğin %55, 1,6:1', () => {
  const b = kirpmaBolgesi({ videoW: 1280, videoH: 720, kutuW: 560, kutuH: 315 })
  yakin(b.sw, 1280 * 0.55) // kutu = video ölçeği 0,4375 -> çerçeve 308 px = video 704 px
  yakin(b.sh, b.sw / 1.6)
  yakin(b.sx, (1280 - b.sw) / 2)
  yakin(b.sy, (720 - b.sh) / 2)
})

test('kırpma bölgesi: dikey telefon (video 720x1280, kutu 390x234 cover): üst/alt taşan kısım hesaba katılır', () => {
  const b = kirpmaBolgesi({ videoW: 720, videoH: 1280, kutuW: 390, kutuH: 234 })
  // ölçek = 390/720; kutu videonun yalnızca ortadaki şeridini gösterir
  yakin(b.sw, (390 * 0.55) / (390 / 720)) // 396
  yakin(b.sh, b.sw / 1.6)
  yakin(b.sx + b.sw / 2, 360) // yatayda video merkezi
  yakin(b.sy + b.sh / 2, 640) // dikeyde video merkezi
  // kutuda görünen şerit: videonun 234/ (390/720) = 432 px yüksekliği; çerçeve onun içinde kalmalı
  assert.ok(b.sy >= 640 - 216 && b.sy + b.sh <= 640 + 216)
})

test('kırpma bölgesi: yatay video, kutu daha dar (4:3) ise yanlar taşar; çerçeve yine görünen bölgenin içinde ve ortada', () => {
  const b = kirpmaBolgesi({ videoW: 1920, videoH: 1080, kutuW: 400, kutuH: 300 })
  const olcek = 300 / 1080 // cover: yükseklik doldurur
  yakin(b.sw, (400 * 0.55) / olcek)
  yakin(b.sx + b.sw / 2, 960)
  yakin(b.sy + b.sh / 2, 540)
  assert.ok(b.sx >= 0 && b.sx + b.sw <= 1920 && b.sy >= 0 && b.sy + b.sh <= 1080)
})

test('kırpma bölgesi: çerçeve her zaman 1,6:1, ortada ve video sınırları içinde (çok sayıda boyut)', () => {
  assert.equal(KAMERA_CERCEVE_GENISLIK_ORANI, 0.55)
  assert.equal(KAMERA_CERCEVE_EN_BOY, 1.6)
  const videolar = [[640, 480], [1280, 720], [1920, 1080], [720, 1280], [1080, 1920], [480, 640], [3840, 2160]]
  const kutular = [[390, 234], [560, 315], [640, 320], [320, 200], [900, 320], [360, 240]]
  for (const [vw, vh] of videolar) {
    for (const [kw, kh] of kutular) {
      const b = kirpmaBolgesi({ videoW: vw, videoH: vh, kutuW: kw, kutuH: kh })
      assert.ok(b, `${vw}x${vh} / ${kw}x${kh}`)
      yakin(b.sw / b.sh, 1.6, 1e-6)
      assert.ok(b.sx >= -1e-9 && b.sy >= -1e-9 && b.sx + b.sw <= vw + 1e-9 && b.sy + b.sh <= vh + 1e-9)
      yakin(b.sx + b.sw / 2, vw / 2, 1e-6)
      yakin(b.sy + b.sh / 2, vh / 2, 1e-6)
      // kutudaki çerçeve genişliği = kutunun %55'i
      const olcek = Math.max(kw / vw, kh / vh)
      yakin(b.sw * olcek, kw * 0.55, 1e-6)
    }
  }
})

test('kırpma bölgesi: geçersiz boyut (video henüz hazır değil) ya da çok basık kutu için null', () => {
  assert.equal(kirpmaBolgesi({ videoW: 0, videoH: 0, kutuW: 400, kutuH: 300 }), null)
  assert.equal(kirpmaBolgesi({ videoW: 1280, videoH: 720, kutuW: 0, kutuH: 300 }), null)
  assert.equal(kirpmaBolgesi({ videoW: 1280, videoH: 720, kutuW: 800, kutuH: 100 }), null) // çerçeve yüksekliği 800 * 0.55 / 1.6 = 275 px > 100
})

test('listede mi kararı: Set ve dizi, kod eşleşmesi tam', () => {
  const liste = [{ kod: '99997777', deger: 5 }, { kod: '99997785', deger: 10 }]
  assert.equal(listedeMi(liste, '99997777'), true)
  assert.equal(listedeMi(liste, '99997793'), false)
  assert.equal(listedeMi([], '99997777'), false)
  assert.equal(listedeMi(undefined, '99997777'), false)
  const kumes = new Set(['99997777'])
  assert.equal(listedeMi(kumes, '99997777'), true)
  assert.equal(listedeMi(kumes, '99997785'), false)
  kumes.clear() // "Yeni müşteri": aynı fiş artık listede değil -> sunucuya gider (kırmızı uyarı yolu)
  assert.equal(listedeMi(kumes, '99997777'), false)
  // Sayım: anahtar stand|kod; başka standdaki aynı kod listede sayılmaz
  const sayilan = new Set(['standA|99997777'])
  assert.equal(listedeMi(sayilan, 'standA|99997777'), true)
  assert.equal(listedeMi(sayilan, 'standB|99997777'), false)
})

test('tekrar mesajları: sakin, alarm içermeyen metinler', () => {
  assert.equal(TEKRAR_MESAJLARI.sat.ayrinti, 'Bu fiş zaten bu müşterinin listesinde.')
  assert.match(TEKRAR_MESAJLARI.say.baslik, /ZATEN SAYILDI/)
  assert.ok(!/vermeyin/i.test(TEKRAR_MESAJLARI.sat.ayrinti))
})

test('çerçeve barkodu rahat kapsar (barkod görüntü genişliğinin ~%21i; çerçeve %55)', () => {
  const barkodOrani = 0.21 // görüntü genişliğine oranla (tipik çalışma mesafesi)
  assert.ok(barkodOrani < KAMERA_CERCEVE_GENISLIK_ORANI)
  // barkod + iki yan boşluk (10 modül = 99 modül): çerçeveye sığmalı
  const bosluklu = barkodOrani * (99 / 79)
  assert.ok(bosluklu < KAMERA_CERCEVE_GENISLIK_ORANI)
})

test('çerçeve masaüstü (en çok 640x320) ve telefon kutularına sığar; yalnızca çok basık kutuda null', () => {
  const kutular = [[640, 320], [640, 360], [560, 315], [390, 234], [360, 203], [320, 180], [320, 200], [900, 320]]
  for (const [kw, kh] of kutular) {
    const kutuW = Math.min(kw, 640)
    const b = kirpmaBolgesi({ videoW: 1280, videoH: 720, kutuW, kutuH: Math.min(kh, 320) })
    assert.ok(b, `${kw}x${kh}`)
    // çerçeve kutuya sığıyor: yükseklik = genişlik / 1,6
    assert.ok((kutuW * KAMERA_CERCEVE_GENISLIK_ORANI) / KAMERA_CERCEVE_EN_BOY <= Math.min(kh, 320))
  }
  // sınır: kutu en:boy oranı 1,6 / 0,55 = 2,909'dan daha basıksa null
  assert.equal(kirpmaBolgesi({ videoW: 1280, videoH: 720, kutuW: 640, kutuH: 640 / 2.9 }) === null, false)
  assert.equal(kirpmaBolgesi({ videoW: 1280, videoH: 720, kutuW: 640, kutuH: 640 / 2.95 }), null)
})

test('dikey barkod sınırı: 34 mm uzunluk çerçeve yüksekliğine (genişliğin 0,55/1,6 = %34,4) sığmalı', () => {
  const cerceveYuksekligiOrani = KAMERA_CERCEVE_GENISLIK_ORANI / KAMERA_CERCEVE_EN_BOY // görüntü genişliğine oranla
  assert.ok(Math.abs(cerceveYuksekligiOrani - 0.34375) < 1e-9)
  const barkodUzunlukOrani = 0.21 // yatay hâliyle görüntü genişliğinin %21'i (34 mm)
  assert.ok(barkodUzunlukOrani * (99 / 79) < cerceveYuksekligiOrani) // boşluklarıyla sığar
  // barkod uzunluğu görüntü genişliğinin 0,34375 * 79/99 = %27,4'ünü aşarsa dikey okuma için çerçeveye sığmaz
  const enBuyukDikeyUzunluk = cerceveYuksekligiOrani * (79 / 99)
  assert.ok(Math.abs(enBuyukDikeyUzunluk - 0.2743) < 1e-3)
})

// nokta(x, y): ZXing ResultPoint benzeri. Varsayılan y = ortada.
const nokta = (x, y = 150) => ({ getX: () => x, getY: () => y })

test('merkezdeMi: ortadaki %50 (x ve y oranı 0,25 - 0,75) kabul; kenarlar ve boş/geçersiz girdi reddedilir', () => {
  // tuval 300 x 300: kabul aralığı 75 - 225 (her iki eksende)
  assert.equal(merkezdeMi([nokta(100), nokta(200)], 300, 300), true) // orta 150, 150
  assert.equal(merkezdeMi([nokta(150)], 300, 300), true) // tek nokta, tam merkez
  assert.equal(merkezdeMi([{ x: 120, y: 140 }, { x: 180, y: 140 }], 300, 300), true) // düz { x, y } biçimi
  // sınırlar dahil (x ve y)
  assert.equal(merkezdeMi([nokta(75)], 300, 300), true)
  assert.equal(merkezdeMi([nokta(225)], 300, 300), true)
  assert.equal(merkezdeMi([nokta(150, 75)], 300, 300), true)
  assert.equal(merkezdeMi([nokta(150, 225)], 300, 300), true)
  assert.equal(merkezdeMi([nokta(74.9)], 300, 300), false)
  assert.equal(merkezdeMi([nokta(225.1)], 300, 300), false)
  assert.equal(merkezdeMi([nokta(150, 74.9)], 300, 300), false)
  assert.equal(merkezdeMi([nokta(150, 225.1)], 300, 300), false)
  // kenara yakın: barkodun bir ucu ortada olsa bile orta noktası dışarıdaysa red
  assert.equal(merkezdeMi([nokta(10), nokta(110)], 300, 300), false) // orta x 60 -> oran 0,2
  assert.equal(merkezdeMi([nokta(190), nokta(290)], 300, 300), false) // orta x 240 -> oran 0,8
  assert.equal(merkezdeMi([nokta(0), nokta(300)], 300, 300), true) // tüm genişliği kaplayan barkod: orta 150
  // boş, eksik, bozuk girdi: kabul edilmez (sessizce yok sayılır)
  assert.equal(merkezdeMi([], 300, 300), false)
  assert.equal(merkezdeMi(undefined, 300, 300), false)
  assert.equal(merkezdeMi(null, 300, 300), false)
  assert.equal(merkezdeMi([nokta(150)], 0, 300), false)
  assert.equal(merkezdeMi([nokta(150)], 300, 0), false)
  assert.equal(merkezdeMi([nokta(150)], 300), false) // yükseklik verilmedi
  assert.equal(merkezdeMi([nokta(150)], NaN, 300), false)
  assert.equal(merkezdeMi([{ y: 5 }], 300, 300), false) // x yok
  assert.equal(merkezdeMi([{ x: 5 }], 300, 300), false) // y yok
  assert.equal(merkezdeMi([nokta(NaN)], 300, 300), false)
  assert.equal(merkezdeMi('150', 300, 300), false)
})

test('merkezdeMi: yatay barkod (tuval 480x300), ZXing\'in gerçek çıktısına benzer noktalarla', () => {
  // yatay: iki nokta aynı satırda (y = 150), x'ler barkodun iki ucu
  assert.equal(merkezdeMi([nokta(104, 150), nokta(368, 150)], 480, 300), true)
  // ters (180°): ZXing x'leri canvas'a göre geri çevirir (375, 111): orta nokta simetrik, sonuç aynı
  assert.equal(merkezdeMi([nokta(375, 150), nokta(111, 150)], 480, 300), true)
  // sola kaymış barkod (orta x 97 / 480 = 0,20): red; ters hali (orta x 383 / 480 = 0,80): red
  assert.equal(merkezdeMi([nokta(31, 149), nokta(163, 149)], 480, 300), false)
  assert.equal(merkezdeMi([nokta(448, 149), nokta(316, 149)], 480, 300), false)
  // barkod çerçevenin üst/alt kenarında (taranan satır y = 30 ya da 280): red
  assert.equal(merkezdeMi([nokta(104, 30), nokta(368, 30)], 480, 300), false)
  assert.equal(merkezdeMi([nokta(104, 280), nokta(368, 280)], 480, 300), false)
})

test('merkezdeMi: dikey barkod (döndürülmüş tuval 300x480): x taranan çizgi, y barkodun iki ucu', () => {
  // gerçek ölçülen noktalar (90° ve 270°): x ~ 82-217, y = 240 -> döndürülmüş tuvalde orta (150, 240) -> 0,5 ve 0,5
  assert.equal(merkezdeMi([nokta(82, 240), nokta(214, 240)], 300, 480), true)
  assert.equal(merkezdeMi([nokta(217, 240), nokta(85, 240)], 300, 480), true)
  // ters sonuç: yalnızca x'e bakılırsa 150/300 = 0,5 geçerdi; y de merkez dışındaysa red olmalı
  assert.equal(merkezdeMi([nokta(150, 20), nokta(150, 100)], 300, 480), false) // y orta 60 / 480 = 0,125
  assert.equal(merkezdeMi([nokta(150, 400), nokta(150, 470)], 300, 480), false) // y orta 435 / 480 = 0,91
  // x'i çerçevenin kenarında kalan dikey barkod: red (ölçülen örnek: x 82-214 -> orta 148; sağ kenar örneği 39 / 300 -> 0,13)
  assert.equal(merkezdeMi([nokta(39, 240), nokta(39, 240)], 300, 480), false)
})

// ---- Fiş kod listesi: indirme ve hariç tutma ----
// Test kodları (Luhn geçerli): 99997777, 99997785, 99997793; sentetik, gerçek fiş kodu DEĞİL
const K1 = '99997777'
const K2 = '99997785'
const K3 = '99997793'
const fis = (code, denomination = 5, status = 'printed') => ({ code, denomination, status })

test('kodlarTamMi: boş, geçersiz kod, tekrar ve sıra bozukluğunda tam değil', () => {
  assert.deepEqual(kodlarTamMi([fis(K1), fis(K2), fis(K3)]), { tamam: true, neden: '' })
  assert.equal(kodlarTamMi([]).neden, 'bos')
  assert.equal(kodlarTamMi(null).neden, 'bos')
  assert.equal(kodlarTamMi([fis(K1), fis('99997778')]).neden, 'gecersiz_kod') // Luhn tutmuyor
  assert.equal(kodlarTamMi([fis(K1), fis(K1)]).neden, 'sira_veya_tekrar') // sayfa sınırında çift sayma
  assert.equal(kodlarTamMi([fis(K2), fis(K1)]).neden, 'sira_veya_tekrar')
})

test('degerAdetleri: 5/10/20/50/100 ve toplam', () => {
  const t = degerAdetleri([fis('a', 5), fis('b', 5), fis('c', 10), fis('d', 50), fis('e', 100), fis('f', 100), fis('g', 100), fis('h', 7)])
  assert.deepEqual(t, { 5: 2, 10: 1, 20: 0, 50: 1, 100: 3, diger: 1, toplam: 8 })
  assert.deepEqual(degerAdetleri([]), { 5: 0, 10: 0, 20: 0, 50: 0, 100: 0, diger: 0, toplam: 0 })
  assert.equal(degerAdetleri(undefined).toplam, 0)
})

test('kodlarCsv: başlık satırı kod;deger;durum, BOM ve CRLF', () => {
  const c = kodlarCsv([fis(K1, 5, 'printed'), fis(K2, 100, 'redeemed')])
  assert.equal(c, `﻿kod;deger;durum\r\n${K1};5;printed\r\n${K2};100;redeemed\r\n`)
  assert.equal(kodlarCsv([]), '﻿kod;deger;durum\r\n') // yalnızca başlık
})

test('kodDosyaAdi: kermes-kodlar-YYYY-MM-DD-SSDD.csv', () => {
  assert.equal(kodDosyaAdi(new Date(2026, 11, 4, 9, 5)), 'kermes-kodlar-2026-12-04-0905.csv')
  assert.equal(kodDosyaAdi(new Date(2027, 0, 31, 23, 59)), 'kermes-kodlar-2027-01-31-2359.csv')
})

test('kodListesiAyristir: indirilen biçim (BOM, başlık, CRLF) gidiş-dönüş', () => {
  const csv = kodlarCsv([fis(K1), fis(K2, 10), fis(K3, 20)])
  const r = kodListesiAyristir(csv)
  assert.deepEqual([...r.kodlar].sort(), [K1, K2, K3])
  assert.deepEqual([r.satir, r.gecerli, r.tekrar, r.gecersiz, r.baslikVar], [3, 3, 0, 0, true])
})

test('kodListesiAyristir: boş dosya ve yalnızca boşluk', () => {
  for (const m of ['', '   \r\n\n  ', undefined, null]) {
    const r = kodListesiAyristir(m)
    assert.deepEqual([r.kodlar.size, r.satir, r.gecersiz, r.baslikVar], [0, 0, 0, false])
  }
  const yalnizBaslik = kodListesiAyristir('kod;deger;durum\r\n')
  assert.deepEqual([yalnizBaslik.kodlar.size, yalnizBaslik.satir, yalnizBaslik.baslikVar], [0, 0, true])
})

test('kodListesiAyristir: başlıksız dosya (ilk satır da veridir), ilk sütun kod', () => {
  const r = kodListesiAyristir(`${K1}\n${K2};10;sold\n${K3},20\n`)
  assert.deepEqual([...r.kodlar].sort(), [K1, K2, K3])
  assert.equal(r.baslikVar, false)
  assert.equal(r.satir, 3)
})

test('kodListesiAyristir: kod sütunu ilk sütun olmasa da başlığa göre bulunur', () => {
  const r = kodListesiAyristir(`deger,durum,KOD\n5,printed,${K1}\n10,sold,${K2}`)
  assert.deepEqual([...r.kodlar].sort(), [K1, K2])
  assert.equal(r.baslikVar, true)
})

test('kodListesiAyristir: tekrarlayan kodlar bir kez sayılır, tekrar sayısı raporlanır', () => {
  const r = kodListesiAyristir(`kod\n${K1}\n${K1}\n${K2}\n${K1}\n`)
  assert.deepEqual([r.gecerli, r.tekrar, r.gecersiz, r.satir], [2, 2, 0, 4])
})

test('kodListesiAyristir: boşluk, tırnak, CRLF/CR ve sekme ayırıcı', () => {
  const r = kodListesiAyristir(`kod\t deger\r\n  ${K1} \t5\r\n"${K2}"\t10\r${K3}\t20`)
  assert.deepEqual([...r.kodlar].sort(), [K1, K2, K3])
  assert.equal(r.gecersiz, 0)
})

test('kodListesiAyristir: geçersiz Luhn, kısa, uzun, harfli satırlar sayılır ve alınmaz', () => {
  const r = kodListesiAyristir(['kod', K1, '99997778', '1234567', '123456789', 'ABCDEFGH', '', ';5;x', K2].join('\n'))
  assert.deepEqual([...r.kodlar].sort(), [K1, K2])
  assert.equal(r.gecersiz, 5) // Luhn, 7 hane, 9 hane, harfli, boş ilk sütun (;5;x)
  assert.equal(r.satir, 7) // tamamen boş satır atlanır
})

test('haricTut: liste yok/boş ise aynen; eşleşenleri çıkarır; hiç eşleşmezse hiçbirini; hepsi eşleşirse boş', () => {
  const fisler = [fis(K1), fis(K2), fis(K3)]
  assert.deepEqual(haricTut(fisler, null), { kalan: fisler, cikarilan: 0 })
  assert.deepEqual(haricTut(fisler, new Set()), { kalan: fisler, cikarilan: 0 })
  const bir = haricTut(fisler, new Set([K2]))
  assert.deepEqual(bir.kalan.map((f) => f.code), [K1, K3])
  assert.equal(bir.cikarilan, 1)
  const hicbiri = haricTut(fisler, new Set(['11111118']))
  assert.equal(hicbiri.cikarilan, 0)
  assert.equal(hicbiri.kalan.length, 3)
  const hepsi = haricTut(fisler, new Set([K1, K2, K3, '11111118']))
  assert.deepEqual([hepsi.kalan.length, hepsi.cikarilan], [0, 3])
  assert.equal(fisler.length, 3) // girdi değişmedi
})

test('hariç tutma sonrası sayfalama: sayfa numaraları hariç tutulmuş listeye göre', () => {
  const eski = Array.from({ length: 48 }, (_, i) => fis(String(10000000 + i), 10))
  const yeni = Array.from({ length: 30 }, (_, i) => fis(String(20000000 + i), 10))
  const hepsi = [...eski, ...yeni].sort(() => 0) // sıra rastgele olabilir: aşağıda sıralanır
  const haric = new Set(eski.map((f) => f.code))
  const { kalan } = haricTut(hepsi, haric)
  const sayfalar = sayfalaraBol(fisleriSirala(kalan))
  assert.deepEqual(sayfalar.map((s) => s.length), [24, 6]) // 30 yeni fiş = 2 sayfa
  assert.ok(sayfalar.flat().every((f) => f.code.startsWith('2')))
  assert.equal(sayfalaraBol(fisleriSirala(kalan), { baslaSayfa: 2, kacSayfa: 1 })[0].length, 6)
  assert.deepEqual(sayfalaraBol([]), []) // hepsi hariç: yazdırılacak sayfa yok
})
