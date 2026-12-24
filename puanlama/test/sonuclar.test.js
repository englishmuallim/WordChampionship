import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import {
  ADIMLAR, OKULLAR, SON_ADIM, VARSAYILAN_ALT_SATIR, VARSAYILAN_VURGULU, adimEtiketi, ayniDurumMu, bosDereceler, boyutSinifi,
  HOS_TEKRAR_MS, canliGecisMi, hedefAdim, listeAyristir, okulBul, sonrakiEtiketi, tusKomutu,
} from '../src/lib/sonuclar.js'

test('tek yarışma, 5 adım: başlık, 3., 2., 1., kürsü (SQL ile aynı sıra)', () => {
  assert.equal(ADIMLAR.length, 5)
  assert.equal(SON_ADIM, 4)
  assert.deepEqual(ADIMLAR.map((a) => (a.sira ? `${a.tur}${a.sira}` : a.tur)), ['baslik', 'kisi3', 'kisi2', 'kisi1', 'kursu'])
  // SQL: adım 1 -> 3., 2 -> 2., 3 -> 1. (sira = 4 - adım)
  for (const i of [1, 2, 3]) assert.equal(ADIMLAR[i].sira, 4 - i)
})

test('varsayılan başlık metinleri', () => {
  assert.equal(VARSAYILAN_VURGULU, 'Genç Sada')
  assert.equal(VARSAYILAN_ALT_SATIR, 'Gaziantep İl Finali')
})

test('etiketler', () => {
  assert.equal(adimEtiketi(-1), 'Bekleme ekranı')
  assert.equal(adimEtiketi(0), 'Başlık')
  assert.equal(adimEtiketi(1), '3. açıklanıyor')
  assert.equal(adimEtiketi(3), '1. açıklanıyor')
  assert.equal(adimEtiketi(4), 'Kürsü (üçü birden)')
  assert.equal(sonrakiEtiketi(4), 'son ekran')
  assert.equal(sonrakiEtiketi(-1), 'Başlık')
})

test('boş dereceler: bekleme ekranında uyarı yok, boşluk boş sayılır', () => {
  const k = { 1: { isim: 'A' }, 2: { isim: '  ' }, 3: { isim: '' } }
  assert.deepEqual(bosDereceler(k, 0), [2, 3])
  assert.deepEqual(bosDereceler(k, 3), [2, 3])
  assert.deepEqual(bosDereceler(k, -1), [])
  assert.deepEqual(bosDereceler({}, 1), [1, 2, 3])
})

test('klavye komutları ve hedef adım', () => {
  for (const t of ['ArrowRight', 'PageDown', ' ', 'Enter']) assert.equal(tusKomutu(t), 'ileri')
  for (const t of ['ArrowLeft', 'PageUp']) assert.equal(tusKomutu(t), 'geri')
  assert.equal(tusKomutu('b'), 'bekle')
  assert.equal(tusKomutu('B'), 'bekle')
  assert.equal(tusKomutu('x'), null)
  assert.equal(hedefAdim('ileri', -1), 0)
  assert.equal(hedefAdim('ileri', 3), 4)
  assert.equal(hedefAdim('ileri', 4), null)
  assert.equal(hedefAdim('geri', 0), -1)
  assert.equal(hedefAdim('geri', -1), null)
  assert.equal(hedefAdim('bekle', 2), -1)
  assert.equal(hedefAdim('bekle', -1), null)
})

test('canlı geçiş: yalnızca önceki durum varsa ve sürüm artmışsa', () => {
  const eski = { surum: 4, canli: false }
  assert.equal(canliGecisMi(eski, { surum: 5, canli: true }), true)
  assert.equal(canliGecisMi(eski, { surum: 9, canli: true }), true)
  assert.equal(canliGecisMi(null, { surum: 5, canli: true }), false) // sayfa yenilendi: davul yok
  assert.equal(canliGecisMi({ surum: 5, canli: true }, { surum: 5, canli: true }), false) // aynı sürüm
  assert.equal(canliGecisMi(eski, { surum: 5, canli: false }), false)
  assert.equal(canliGecisMi(eski, { surum: 3, canli: true }), false)
})

test('ayniDurumMu', () => {
  assert.equal(ayniDurumMu({ a: 1 }, { a: 1 }), true)
  assert.equal(ayniDurumMu({ a: 1 }, { a: 2 }), false)
  assert.equal(ayniDurumMu(null, undefined), true)
})

test('yazı boyutu sınıfı: uzunluğa göre kademeler, boş metin normal', () => {
  assert.equal(boyutSinifi(''), 'k0')
  assert.equal(boyutSinifi(null), 'k0')
  assert.equal(boyutSinifi('a'.repeat(24)), 'k0')
  assert.equal(boyutSinifi('a'.repeat(25)), 'k1')
  assert.equal(boyutSinifi('a'.repeat(40)), 'k1')
  assert.equal(boyutSinifi('a'.repeat(41)), 'k2')
  assert.equal(boyutSinifi('a'.repeat(65)), 'k3')
  assert.equal(boyutSinifi('  ' + 'a'.repeat(24) + '  '), 'k0') // kenar boşlukları sayılmaz
  assert.equal(boyutSinifi('a'.repeat(17), [16, 28, 44]), 'k1')
})

test('katılımcı listesi ayrıştırma (uydurma adlarla)', () => {
  const h = listeAyristir('Test Bir - Okul A\n\nTest İki – Okul B - Şube\nTest Üç\tOkul C\nYalnız Ad')
  assert.equal(h.get('Test Bir'), 'Okul A')
  assert.equal(h.get('Test İki'), 'Okul B - Şube')
  assert.equal(h.get('Test Üç'), 'Okul C')
  assert.equal(h.get('Yalnız Ad'), '')
  assert.equal(listeAyristir('').size, 0)
})

test('koordinatör okullar: 3 okul, id 1..3, yarışma adları ve logo dosyaları (büyük/küçük harfe kadar) var', () => {
  assert.deepEqual(OKULLAR.map((o) => o.id), [1, 2, 3])
  const dosyalar = readdirSync(new URL('../src/assets/', import.meta.url))
  for (const o of OKULLAR) {
    assert.ok(o.ad && o.yarisma, `okul ${o.id} adı ve yarışması dolu olmalı`)
    assert.ok(dosyalar.includes(o.logo), `${o.logo} src/assets içinde birebir aynı adla bulunmalı`)
  }
  assert.ok(existsSync(new URL('../src/assets/Kuran.webp', import.meta.url)))
  assert.equal(okulBul(2).ad, 'Boyacı Mahmut Ziylan İmam Hatip Ortaokulu')
  assert.equal(okulBul('3').ad, 'Mahmudiye Anadolu İmam Hatip Lisesi')
  assert.equal(okulBul(null), null)
  assert.equal(okulBul(4), null)
})

test('okul logoları modülü her okulun dosyasını içe aktarır', () => {
  const kod = readFileSync(new URL('../src/lib/okulLogolari.js', import.meta.url), 'utf8')
  for (const o of OKULLAR) assert.ok(kod.includes(`../assets/${o.logo}`), `${o.logo} okulLogolari.js içinde yok`)
})

test('Hoş Geldiniz tekrar aralığı tek sabitte: yaklaşık 12 saniye', () => {
  assert.equal(typeof HOS_TEKRAR_MS, 'number')
  assert.ok(HOS_TEKRAR_MS >= 5000 && HOS_TEKRAR_MS <= 60000)
  assert.equal(HOS_TEKRAR_MS, 12000)
})

test('sahnede kullanılan logo ve görsel dosyaları klasörde birebir aynı adla var (Valilik logosu .jpeg)', () => {
  const dosyalar = readdirSync(new URL('../src/assets/', import.meta.url))
  for (const d of ['DOGM_Logo.png', 'gaziantep_logo.jpeg', 'Kuran.webp']) assert.ok(dosyalar.includes(d), `${d} bulunamadı`)
  const kod = readFileSync(new URL('../src/components/SonucEkran.jsx', import.meta.url), 'utf8')
  assert.ok(kod.includes("../assets/gaziantep_logo.jpeg"))
  assert.ok(!kod.includes("gaziantep_logo.png"))
})

test('sahne derece yazıları: Birincisi, İkincisi, Üçüncüsü (1. sıradan başlar)', async () => {
  const { DERECE_SAHNE } = await import('../src/lib/sonuclar.js')
  assert.deepEqual(DERECE_SAHNE, ['Birincisi', 'İkincisi', 'Üçüncüsü'])
})

test('sahne renkleri CSS değişkenlerinde toplanır (sabit renk kodu yalnızca değişken tanımında)', () => {
  const css = readFileSync(new URL('../src/components/sonucEkran.css', import.meta.url), 'utf8')
  const govde = css.slice(css.indexOf('}', css.indexOf('--sn-hos-1')) )
  assert.ok(css.includes('--sn-bg-merkez') && css.includes('--sn-altin'))
  const sabit = govde.split('\n').filter((l) => /#[0-9a-fA-F]{6}/.test(l) && !/(#fffdf6|#0006|#0008)/.test(l))
  assert.deepEqual(sabit, [])
})

test('arka plan deseni: SVG projede gömülü, CSS değişkenleriyle ayarlanır, animasyonsuz', () => {
  const svg = readFileSync(new URL('../src/assets/desen-sekizgen.svg', import.meta.url), 'utf8')
  assert.ok(svg.includes('<svg') && !/https?:\/\/(?!www\.w3\.org)/.test(svg), 'dış bağlantı olmamalı')
  const css = readFileSync(new URL('../src/components/sonucEkran.css', import.meta.url), 'utf8')
  for (const d of ['--sn-desen-gorunurluk', '--sn-desen-karo', '--sn-desen-orta', '--sn-desen-renk']) assert.ok(css.includes(d), d)
  const blok = css.slice(css.indexOf('.sn::after'))
  assert.ok(blok.includes('desen-sekizgen.svg') && !/animation/.test(blok))
})
