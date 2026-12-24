import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import {
  ADIMLAR, OKULLAR, SON_ADIM, VARSAYILAN_ALT_SATIR, VARSAYILAN_VURGULU, adimEtiketi, ayniDurumMu, bosDereceler, boyutSinifi,
  HOS_TEKRAR_MS, canliGecisMi, hedefAdim, listeAyristir, okulBul, sonrakiEtiketi, tusKomutu,
  hafizVarsayilan, komsuYarismaci, okuyanIndeksi, soyadiBuyut, unvanliAd, yarismaciListesiAyristir, yarismaciMetni, yarismaciSatiriAyristir,
  yarismaciSirala, adParcala, hafizUygula,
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

test('sahnede kullanılan logo ve görsel dosyaları klasörde birebir aynı adla var (Valilik logosu .png)', () => {
  const dosyalar = readdirSync(new URL('../src/assets/', import.meta.url))
  for (const d of ['DOGM_Logo.png', 'gaziantep_logo.png', 'Kuran.webp']) assert.ok(dosyalar.includes(d), `${d} bulunamadı`)
  const kod = readFileSync(new URL('../src/components/SonucEkran.jsx', import.meta.url), 'utf8')
  assert.ok(kod.includes("../assets/gaziantep_logo.png"))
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
  assert.ok(svg.includes('<svg') && !/(href|url\()\s*=?\s*["']?https?:/i.test(svg), 'dış bağlantı olmamalı')
  const css = readFileSync(new URL('../src/components/sonucEkran.css', import.meta.url), 'utf8')
  for (const d of ['--sn-desen-gorunurluk', '--sn-desen-karo', '--sn-desen-orta', '--sn-desen-renk']) assert.ok(css.includes(d), d)
  const bas = css.indexOf('.sn::after {')
  const blok = css.slice(bas, css.indexOf('}', bas))
  assert.ok(blok.includes('desen-sekizgen.svg') && !/animation/.test(blok))
})

// ---- Yarışmacı listesi ve okuma ekranı ----
test('soyadı (son kelime) Türkçe kurallarla büyük harf olur: i -> İ, ı -> I', () => {
  assert.equal(soyadiBuyut('Ali Örnek'), 'Ali ÖRNEK')
  assert.equal(soyadiBuyut('ayşe işık'), 'ayşe İŞIK')
  assert.equal(soyadiBuyut('Ali Ilgaz'), 'Ali ILGAZ')
  assert.equal(soyadiBuyut('Veli İpek'), 'Veli İPEK')
  assert.equal(soyadiBuyut('Ali Deniz Eriş'), 'Ali Deniz ERİŞ')
  assert.equal(soyadiBuyut('Ali Örnek-Yılmaz'), 'Ali ÖRNEK-YILMAZ')
  assert.equal(soyadiBuyut('Ali ÖRNEK'), 'Ali ÖRNEK', 'tekrar çevirmek değiştirmez')
  assert.equal(soyadiBuyut('Ali'), 'Ali', 'tek kelime değişmez')
  assert.equal(soyadiBuyut('  Ali   Örnek  '), 'Ali ÖRNEK')
})

test('satır ayrıştırma: numara ve okul isteğe bağlı', () => {
  assert.deepEqual(yarismaciSatiriAyristir('3 Ali Örnek, Okul Adı'), { sira: 3, isim: 'Ali ÖRNEK', okul: 'Okul Adı' })
  assert.deepEqual(yarismaciSatiriAyristir('Ali Örnek'), { sira: null, isim: 'Ali ÖRNEK', okul: '' })
  assert.deepEqual(yarismaciSatiriAyristir('12. Ayşe Işık , A Okulu, B Şubesi'), { sira: 12, isim: 'Ayşe IŞIK', okul: 'A Okulu, B Şubesi' })
  assert.deepEqual(yarismaciSatiriAyristir('7) Veli Test'), { sira: 7, isim: 'Veli TEST', okul: '' })
  assert.deepEqual(yarismaciSatiriAyristir('4- Veli Test'), { sira: 4, isim: 'Veli TEST', okul: '' })
  assert.equal(yarismaciSatiriAyristir('   '), null)
  assert.equal(yarismaciSatiriAyristir('5').isim, '', 'yalnızca numara: isim yok')
})

test('liste ayrıştırma: boş satırlar atlanır, hatalar ve aynı numara uyarısı bulunur', () => {
  const r = yarismaciListesiAyristir('1 Ali Örnek, A\n\n3 Ayşe Deneme\n3 Veli Test\nCan Yeni\n')
  assert.equal(r.satirlar.length, 4)
  assert.deepEqual(r.tekrarlar, [3])
  assert.deepEqual(r.hatalar, [])
  assert.deepEqual(yarismaciListesiAyristir('9\n10000 Ali Test').hatalar.map((h) => h.satir), [1, 2])
  assert.equal(yarismaciListesiAyristir('a'.repeat(201) + ' b').hatalar.length, 1)
  assert.equal(yarismaciListesiAyristir('Ali Test, ' + 'x'.repeat(201)).hatalar.length, 1)
  assert.deepEqual(yarismaciListesiAyristir('').satirlar, [])
})

test('sıralama: numaralılar numaraya göre, numarasızlar altta yazıldığı sırayla; metne çevrilir', () => {
  const l = [
    { sira: null, isim: 'B' }, { sira: 5, isim: 'C' }, { sira: null, isim: 'A' }, { sira: 2, isim: 'D' }, { sira: 5, isim: 'E' },
  ]
  assert.deepEqual(yarismaciSirala(l).map((r) => r.isim), ['D', 'C', 'E', 'B', 'A'])
  assert.equal(yarismaciMetni([{ sira: 2, isim: 'Ali ÖRNEK', okul: 'O' }, { sira: null, isim: 'Veli TEST', okul: '' }]), '2 Ali ÖRNEK, O\nVeli TEST')
})

test('Hafız unvanı: yalnızca açıkken eklenir ve iki kez eklenmez', () => {
  assert.equal(unvanliAd('Ali ÖRNEK', true), 'Hafız Ali ÖRNEK')
  assert.equal(unvanliAd('Ali ÖRNEK', false), 'Ali ÖRNEK')
  assert.equal(unvanliAd('Hafız Ali ÖRNEK', true), 'Hafız Ali ÖRNEK')
  assert.equal(unvanliAd('HAFIZ Ali ÖRNEK', true), 'HAFIZ Ali ÖRNEK')
  assert.equal(unvanliAd('hafiz Ali', true), 'hafiz Ali')
  assert.equal(unvanliAd('', true), '')
})

test('Hafız unvanı varsayılanı: Emine Konukoğlu ve Boyacı Mahmut Ziylan işaretli, Mahmudiye işaretsiz, okul yoksa işaretsiz', () => {
  assert.equal(hafizVarsayilan(1), true)
  assert.equal(hafizVarsayilan(2), true)
  assert.equal(hafizVarsayilan(3), false)
  assert.equal(hafizVarsayilan(null), false)
  assert.equal(hafizVarsayilan(''), false)
})

test('sonraki/önceki yarışmacı: sahnedekinden, yoksa seçiliden, yoksa baştan; uçlarda null', () => {
  const l = [{ isim: 'A', okul: '' }, { isim: 'B', okul: 'x' }, { isim: 'C', okul: '' }]
  assert.equal(okuyanIndeksi(l, { isim: 'B', okul: 'x' }), 1)
  assert.equal(okuyanIndeksi(l, { isim: 'B', okul: 'y' }), -1)
  assert.equal(okuyanIndeksi(l, null), -1)
  assert.equal(komsuYarismaci(l, -1, -1, 'sonraki'), 0)
  assert.equal(komsuYarismaci(l, -1, -1, 'onceki'), null)
  assert.equal(komsuYarismaci(l, -1, 1, 'sonraki'), 2)
  assert.equal(komsuYarismaci(l, 1, 0, 'sonraki'), 2, 'sahnedeki yarışmacı seçili satırdan önceliklidir')
  assert.equal(komsuYarismaci(l, 1, 2, 'onceki'), 0)
  assert.equal(komsuYarismaci(l, 2, -1, 'sonraki'), null)
  assert.equal(komsuYarismaci(l, 0, -1, 'onceki'), null)
  assert.equal(komsuYarismaci([], -1, -1, 'sonraki'), null)
})

test('12_yarismaci_listesi.sql: güvenlik düzeni ve sahneye yalnızca ad gitmesi', () => {
  const sql = readFileSync(new URL('../sql/kurulum/12_yarismaci_listesi.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes('enable row level security'))
  assert.ok(sql.includes('revoke all on public.wc_sonuc_yarismacilar from public, anon, authenticated'))
  for (const f of ['wc_sonuc_liste_oku()', 'wc_sonuc_liste_yaz(jsonb)', 'wc_sonuc_yarismaci_getir(bigint)', 'wc_sonuc_hafiz_yaz(boolean)']) {
    assert.ok(sql.includes(`revoke execute on function public.${f} from public, anon`), f)
    assert.ok(sql.includes(`grant execute on function public.${f} to authenticated`), f)
  }
  assert.ok(!/grant execute on function public\.wc_sonuc_\w+\([^)]*\) to anon/.test(sql), 'anon yalnızca wc_sahne_durum')
  // okuma ekranı: ekran nesnesi yalnızca tur ve ad içerir; okul yazılan yerde okuyan_okul sahne fonksiyonunda geçmez
  const sahne = sql.slice(sql.indexOf('create or replace function public.wc_sahne_durum'), sql.indexOf('create or replace function public.wc_sonuc_oku'))
  assert.ok(sahne.includes("'tur', 'okuma'") && sahne.includes("'ad'"))
  assert.ok(!sahne.includes('okuyan_okul'), 'sahne fonksiyonu okuyanın okulunu okumaz')
  assert.ok(!sql.includes('drop function'), 'mevcut fonksiyonlar silinmez (canlı sürüm bozulmaz)')
})

test('SonucEkran: okuma ekranı ve sonuç ekranları okul adı göstermez', () => {
  const kod = readFileSync(new URL('../src/components/SonucEkran.jsx', import.meta.url), 'utf8')
  const okuma = kod.slice(kod.indexOf("e.tur === 'okuma'"), kod.indexOf("e.tur === 'kursu'"))
  assert.ok(okuma.includes('e.ad') && !okuma.includes('OkulAlt') && !okuma.includes('e.okul'))
})

test('Hafız unvanı ayrıştırma: yalnızca "Hafız " ile başlayan adlarda unvan ayrılır', () => {
  assert.deepEqual(adParcala('Hafız Ali ÖRNEK'), { unvan: 'Hafız', isim: 'Ali ÖRNEK' })
  assert.deepEqual(adParcala('HAFIZ Ali ÖRNEK'), { unvan: 'Hafız', isim: 'Ali ÖRNEK' })
  assert.deepEqual(adParcala('hafiz Ali'), { unvan: 'Hafız', isim: 'Ali' })
  assert.deepEqual(adParcala('Ali ÖRNEK'), { unvan: null, isim: 'Ali ÖRNEK' })
  assert.deepEqual(adParcala('Hafızoğlu Ali'), { unvan: null, isim: 'Hafızoğlu Ali' })
  assert.deepEqual(adParcala('Hafız'), { unvan: null, isim: 'Hafız' })
  assert.deepEqual(adParcala('—'), { unvan: null, isim: '—' })
  assert.deepEqual(adParcala(''), { unvan: null, isim: '' })
})

test('sahne: alt satır tek stilde, unvan her isim ekranında kullanılır', () => {
  const css = readFileSync(new URL('../src/components/sonucEkran.css', import.meta.url), 'utf8')
  assert.ok(css.includes('--sn-alt-renk') && /\.sn-alt \{[^}]*font-weight: 800[^}]*var\(--sn-alt-renk\)[^}]*text-shadow/.test(css))
  const kod = readFileSync(new URL('../src/components/SonucEkran.jsx', import.meta.url), 'utf8')
  assert.equal((kod.match(/<AdMetni /g) ?? []).length, 3, 'okuma, 3./2./1. ve kürsü')
})

test('Hafız unvanını yalnızca kutu belirler: kapalıyken atılır, açıkken tek kez eklenir', () => {
  // kapalı: kayıtlı ya da elle yazılmış "Hafız" sahneye gitmez
  assert.equal(hafizUygula('Hafız Ali ÖRNEK', false), 'Ali ÖRNEK')
  assert.equal(hafizUygula('hafiz Ali ÖRNEK', false), 'Ali ÖRNEK')
  assert.equal(hafizUygula('HAFIZ Ali ÖRNEK', false), 'Ali ÖRNEK')
  assert.equal(hafizUygula('Ali ÖRNEK', false), 'Ali ÖRNEK')
  // açık: hepsinde görünür, iki kez eklenmez
  assert.equal(hafizUygula('Ali ÖRNEK', true), 'Hafız Ali ÖRNEK')
  assert.equal(hafizUygula('Hafız Ali ÖRNEK', true), 'Hafız Ali ÖRNEK')
  assert.equal(hafizUygula('hafiz Ali ÖRNEK', true), 'Hafız Ali ÖRNEK')
  // yalnız "Hafız" yazılıysa (soyadı gibi tek sözcük) ve boş ad bozulmaz
  assert.equal(hafizUygula('Hafız', false), 'Hafız')
  assert.equal(hafizUygula('', true), '')
  assert.equal(hafizUygula(null, false), '')
  // sahne tarafı kutusuz ad ayrıştırması: kutu kapalıyken sunucu unvanı attığı için unvan satırı çıkmaz
  assert.equal(adParcala(hafizUygula('Hafız Ali ÖRNEK', false)).unvan, null)
  assert.equal(adParcala(hafizUygula('Ali ÖRNEK', true)).unvan, 'Hafız')
})

test('Güzel Okuma yarışmasında (koordinatör okul 3) ve okulsuzken kutu varsayılan olarak işaretsiz gelir', () => {
  assert.equal(hafizVarsayilan(3), false)
  assert.equal(hafizVarsayilan(null), false)
  assert.equal(hafizVarsayilan(1), true)
  const reji = readFileSync(new URL('../src/pages/SonucReji.jsx', import.meta.url), 'utf8')
  assert.match(reji, /useState\(false\)[^\n]*Hafız unvanı ekle/)
})

test('13_hafiz_unvani_kutuya_bagli.sql: sahneye giden tüm adlar kutuya göre düzenlenir, yardımcı kimseye açık değil', () => {
  const sql = readFileSync(new URL('../sql/kurulum/13_hafiz_unvani_kutuya_bagli.sql', import.meta.url), 'utf8')
  // okuma + 3./2./1. + kürsü: üç yerde kullanılır
  assert.equal((sql.match(/public\.wc_ad_unvan\(\s*(v_a\.okuyan_isim|i\.isim)/g) || []).length, 3)
  assert.match(sql, /create or replace function public\.wc_sahne_durum\(\)/)
  assert.match(sql, /revoke execute on function public\.wc_ad_unvan\(text, boolean\) from public/)
  assert.match(sql, /grant execute on function public\.wc_sahne_durum\(\) to anon, authenticated/)
  assert.doesNotMatch(sql, /grant execute on function public\.wc_ad_unvan/)
  assert.doesNotMatch(sql, /^\s*drop\s/im)
  // kayıtlı isimler değiştirilmez
  assert.doesNotMatch(sql, /update\s+public\.wc_sonuc_isimler/i)
})
