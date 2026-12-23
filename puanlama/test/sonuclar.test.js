import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  ADIMLAR, SON_ADIM, YARISMALAR, adimEtiketi, anahtar, ayniDurumMu, bosDereceler, canliGecisMi, hedefAdim, listeAyristir,
  sonrakiEtiketi, tusKomutu,
} from '../src/lib/sonuclar.js'

test('3 yarışma, her biri 5 adım: başlık, 3., 2., 1., kürsü', () => {
  assert.equal(YARISMALAR.length, 3)
  assert.equal(ADIMLAR.length, 15)
  assert.equal(SON_ADIM, 14)
  assert.deepEqual(ADIMLAR.slice(0, 5).map((a) => (a.sira ? `${a.tur}${a.sira}` : a.tur)), ['baslik', 'kisi3', 'kisi2', 'kisi1', 'kursu'])
  assert.equal(ADIMLAR[13].y, 2)
})

test('adım sırası SQL ile aynı: adım % 5 == 3 her zaman 1. aciklaniyor', () => {
  ADIMLAR.forEach((a, i) => {
    assert.equal(a.y, Math.floor(i / 5))
    if (i % 5 === 3) assert.equal(a.sira, 1)
    if (i % 5 === 1) assert.equal(a.sira, 3)
    if (i % 5 === 2) assert.equal(a.sira, 2)
  })
})

test('etiketler', () => {
  assert.equal(adimEtiketi(-1), 'Bekleme ekranı')
  assert.equal(adimEtiketi(0), '1. yarışma – Başlık')
  assert.equal(adimEtiketi(3), '1. yarışma – 1. açıklanıyor')
  assert.equal(adimEtiketi(14), '3. yarışma – Kürsü (üçü birden)')
  assert.equal(sonrakiEtiketi(14), 'son ekran')
  assert.equal(sonrakiEtiketi(-1), '1. yarışma – Başlık')
})

test('boş dereceler: yalnızca gösterilen yarışma için, boşluk boş sayılır', () => {
  const k = { [anahtar(0, 1)]: { isim: 'A' }, [anahtar(0, 2)]: { isim: '  ' }, [anahtar(1, 3)]: { isim: 'B' } }
  assert.deepEqual(bosDereceler(k, 0), [2, 3])
  assert.deepEqual(bosDereceler(k, 5), [1, 2])
  assert.deepEqual(bosDereceler(k, -1), [])
})

test('klavye komutları ve hedef adım', () => {
  for (const t of ['ArrowRight', 'PageDown', ' ', 'Enter']) assert.equal(tusKomutu(t), 'ileri')
  for (const t of ['ArrowLeft', 'PageUp']) assert.equal(tusKomutu(t), 'geri')
  assert.equal(tusKomutu('b'), 'bekle')
  assert.equal(tusKomutu('B'), 'bekle')
  assert.equal(tusKomutu('x'), null)
  assert.equal(hedefAdim('ileri', -1), 0)
  assert.equal(hedefAdim('ileri', 14), null)
  assert.equal(hedefAdim('geri', 0), -1)
  assert.equal(hedefAdim('geri', -1), null)
  assert.equal(hedefAdim('bekle', 7), -1)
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

test('katılımcı listesi ayrıştırma (uydurma adlarla)', () => {
  const h = listeAyristir('Test Bir - Okul A\n\nTest İki – Okul B - Şube\nTest Üç\tOkul C\nYalnız Ad')
  assert.equal(h.get('Test Bir'), 'Okul A')
  assert.equal(h.get('Test İki'), 'Okul B - Şube')
  assert.equal(h.get('Test Üç'), 'Okul C')
  assert.equal(h.get('Yalnız Ad'), '')
  assert.equal(listeAyristir('').size, 0)
})
