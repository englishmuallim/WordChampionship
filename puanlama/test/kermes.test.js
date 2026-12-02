import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  luhnGecerli, kodTemizle, kodDogrula, kodIpucu, kaynakBelirle, sonucTuru, sonucMesaji, siraliKuyruk, zamanAsimli,
  ZamanAsimiHatasi, listeToplami, degerlerToplami, fisleriSirala, sayfaSayisi, sayfalaraBol, barkodCubuklari,
  standCsv, supheliCsv, degerCsv, ciftOkumaKoruyucu, kameraKodu, kameraGuvenliMi, kameraHataMesaji, kameraKisitlari, KAMERA_BEKLEME_MS, KAMERA_ARALIK_MS, DEGERLER, DEGER_RENKLERI, tl, OKUL_ADI, OKUL_ADI_SATIRLARI,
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
