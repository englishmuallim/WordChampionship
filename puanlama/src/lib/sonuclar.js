// Yarışma sonuçları töreni (reji + sahne): saf mantık. Arayüz ve veritabanı çağrısı içermez.
// Her seferinde TEK yarışma gösterilir; yarışma adı rejiden yazılır (kodda sabit ad yok).

export const VARSAYILAN_VURGULU = 'Genç Sada'
export const VARSAYILAN_ALT_SATIR = 'Gaziantep İl Finali'
// Koordinatör okullar. id veritabanında saklanır (1..3); ad, varsayılan yarışma adı ve logo dosyası burada durur.
// logo: src/assets içindeki dosya adı (büyük/küçük harfi dahil; Render büyük/küçük harfe duyarlıdır).
// Logoyu ekranda göstermek için src/lib/okulLogolari.js içinde aynı dosya adı içe aktarılır.
export const OKULLAR = [
  {
    id: 1,
    ad: 'Emine Konukoğlu İmam Hatip Ortaokulu',
    yarisma: 'İmam Hatip Liseleri Arası Hafızlık Yarışması',
    logo: 'Emine_K_logo.jpg',
    hafiz: true, // koordinatör okul seçilince "Hafız unvanı ekle" kutusu bu değerle gelir (elle değiştirilebilir)
  },
  {
    id: 2,
    ad: 'Boyacı Mahmut Ziylan İmam Hatip Ortaokulu',
    yarisma: 'İmam Hatip Ortaokulları Arası Hafızlık Yarışması',
    logo: 'okul-logo.png',
    hafiz: true,
  },
  {
    id: 3,
    ad: 'Mahmudiye Anadolu İmam Hatip Lisesi',
    yarisma: 'İmam Hatip Liseleri Arası Kur’an-ı Kerim’i Güzel Okuma Yarışması',
    logo: 'Mahmudiye_logo.jpeg',
    hafiz: false,
  },
]
export const okulBul = (id) => OKULLAR.find((o) => o.id === Number(id)) ?? null

// Bekleme ekranındaki "Hoş Geldiniz" giriş animasyonunun yeniden oynama aralığı (milisaniye). Tek değişiklik noktası.
export const HOS_TEKRAR_MS = 12000

export const DERECE = ['Birinci', 'İkinci', 'Üçüncü']
// Sahnede derece yazısı (Birincisi…): reji yer tutucularında DERECE kullanılır.
export const DERECE_SAHNE = ['Birincisi', 'İkincisi', 'Üçüncüsü']

// Adımlar: başlık, 3., 2., 1., kürsü. Sıra veritabanındaki wc_sonuc_adim_git ile aynıdır (-1 = bekleme).
export const ADIMLAR = [
  { tur: 'baslik' },
  { tur: 'kisi', sira: 3 },
  { tur: 'kisi', sira: 2 },
  { tur: 'kisi', sira: 1 },
  { tur: 'kursu' },
]
export const SON_ADIM = ADIMLAR.length - 1

export function adimEtiketi(i) {
  if (i < 0) return 'Bekleme ekranı'
  const a = ADIMLAR[i]
  if (!a) return '—'
  return a.tur === 'baslik' ? 'Başlık' : a.tur === 'kursu' ? 'Kürsü (üçü birden)' : `${a.sira}. açıklanıyor`
}

export const sonrakiEtiketi = (i) => (i + 1 <= SON_ADIM ? adimEtiketi(i + 1) : 'son ekran')

// İsmi boş kalan dereceler (1..3). Bekleme ekranındayken uyarı gerekmez.
// kisiler: { 1: {isim, okul}, 2: ..., 3: ... }
export function bosDereceler(kisiler, adim) {
  if (adim < 0) return []
  return [1, 2, 3].filter((s) => !String(kisiler[s]?.isim ?? '').trim())
}

// Klavye tuşu -> komut. Reji ve testler için.
export function tusKomutu(tus) {
  if (['ArrowRight', 'PageDown', ' ', 'Enter'].includes(tus)) return 'ileri'
  if (['ArrowLeft', 'PageUp'].includes(tus)) return 'geri'
  if (String(tus).toLowerCase() === 'b') return 'bekle'
  return null
}

// Komutun gideceği adım; gidilemiyorsa null (örneğin son adımda ileri).
export function hedefAdim(komut, adim) {
  if (komut === 'ileri') return adim < SON_ADIM ? adim + 1 : null
  if (komut === 'geri') return adim > -1 ? adim - 1 : null
  if (komut === 'bekle') return adim === -1 ? null : -1
  return null
}

// Sahne: davul ve "Ve birinci…" beklemesi yalnızca canlı geçişte olur: bu sayfa önceki durumu görmüş ve
// sunucu yeni bir sürümle "canlı" demişse. Sayfa yenilenince (önceki yok) ya da aynı sürümde olmaz.
export function canliGecisMi(onceki, yeni) {
  return Boolean(onceki && yeni && yeni.canli && yeni.surum > onceki.surum)
}

// Sahnenin ekranı değişti mi? (içerik değişse bile aynı sürümde animasyon yeniden başlamaz)
export const ayniDurumMu = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// Metin uzunluğuna göre yazı boyutu sınıfı: uzun isim ve yarışma adı 16:9 ve 4:3 ekranda taşmasın diye küçülür.
// Eşikler karakter sayısıdır (boşluklar dahil). Üç kademe: 'k0' normal, 'k1' uzun, 'k2' çok uzun, 'k3' aşırı uzun.
export function boyutSinifi(metin, esikler = [24, 40, 64]) {
  const n = String(metin ?? '').trim().length
  if (n <= esikler[0]) return 'k0'
  if (n <= esikler[1]) return 'k1'
  if (n <= esikler[2]) return 'k2'
  return 'k3'
}

// Katılımcı listesi metni ("Ad Soyad - Okul" satırları) -> Map(ad -> okul)
export function listeAyristir(metin) {
  const harita = new Map()
  for (const satir of String(metin ?? '').split('\n').map((s) => s.trim()).filter(Boolean)) {
    const [isim, ...okul] = satir.split(/\s+[-–]\s+|\t/)
    if (isim.trim()) harita.set(isim.trim(), okul.join(' - ').trim())
  }
  return harita
}

// ---------------------------------------------------------------------------------------------
// Yarışmacı listesi (okuma ekranı). Satır biçimi: "3 Ali Örnek, Okul Adı" — baştaki numara ve virgülden sonraki okul isteğe bağlı.
// ---------------------------------------------------------------------------------------------
export const SIRA_EN_COK = 9999
export const LISTE_EN_COK = 1000
export const ALAN_EN_COK = 200

// Koordinatör okul seçilince "Hafız unvanı ekle" kutusunun varsayılanı (seçilmediyse işaretsiz).
export const hafizVarsayilan = (okulId) => Boolean(okulBul(okulId)?.hafiz)

export const trBuyuk = (s) => String(s ?? '').toLocaleUpperCase('tr-TR')

// Soyadı (son kelime) Türkçe kurallarla büyük harfe çevrilir (i -> İ, ı -> I). Tek kelimelik ad değişmez.
export function soyadiBuyut(isim) {
  const k = String(isim ?? '').trim().split(/\s+/).filter(Boolean)
  if (k.length < 2) return k.join(' ')
  k[k.length - 1] = trBuyuk(k[k.length - 1])
  return k.join(' ')
}

// Ada "Hafız" unvanı ekler (zaten varsa tekrar eklemez; büyük/küçük harf ve ı/i fark etmez).
export function unvanliAd(isim, hafiz) {
  const ad = String(isim ?? '').trim()
  if (!hafiz || !ad) return ad
  const kucuk = ad.toLocaleLowerCase('tr-TR')
  return kucuk.startsWith('hafız ') || kucuk.startsWith('hafiz ') ? ad : `Hafız ${ad}`
}

// Sahnede görünecek ad: kutu (hafiz) tek kaynaktır. Kapalıysa baştaki "Hafız" atılır, açıksa tek "Hafız" olur.
// (wc_sahne_durum'daki wc_ad_unvan ile aynı kural: 13_hafiz_unvani_kutuya_bagli.sql.)
export function hafizUygula(isim, hafiz) {
  const ad = String(isim ?? '').trim()
  if (!ad) return ad
  const duz = ad.replace(/^h[aA]f[ıIiİ]z\s+(?=\S)/i, '')
  return hafiz ? `Hafız ${duz}` : duz
}

// Tek satır -> { sira, isim, okul } ya da null (boş satır). Numara: "3 ", "3. ", "3) ", "3- ", "3: " ile başlayabilir.
export function yarismaciSatiriAyristir(satir) {
  let s = String(satir ?? '').trim()
  if (!s) return null
  let sira = null
  const m = s.match(/^(\d+)(?:\s*[.)\-:]\s*|\s+)(.*)$/)
  if (m) {
    sira = Number(m[1])
    s = m[2].trim()
  } else if (/^\d+$/.test(s)) {
    return { sira: Number(s), isim: '', okul: '' }
  }
  const i = s.indexOf(',')
  const ham = (i < 0 ? s : s.slice(0, i)).replace(/\s+/g, ' ').trim()
  const okul = i < 0 ? '' : s.slice(i + 1).replace(/\s+/g, ' ').trim()
  return { sira, isim: soyadiBuyut(ham), okul }
}

// Metin kutusu -> { satirlar: [{sira, isim, okul, satir}], hatalar: [{satir, mesaj}], tekrarlar: [numara] }
// tekrarlar: birden çok satırda yazılmış numaralar (uyarı; kaydı engellemez). hatalar kaydı engeller.
export function yarismaciListesiAyristir(metin) {
  const satirlar = []
  const hatalar = []
  String(metin ?? '').split(/\r?\n/).forEach((ham, i) => {
    const r = yarismaciSatiriAyristir(ham)
    if (!r) return
    const satir = i + 1
    if (!r.isim) return hatalar.push({ satir, mesaj: 'İsim yok' })
    if (r.sira !== null && (r.sira < 1 || r.sira > SIRA_EN_COK)) return hatalar.push({ satir, mesaj: `Numara 1 ile ${SIRA_EN_COK} arasında olmalı` })
    if (r.isim.length > ALAN_EN_COK || r.okul.length > ALAN_EN_COK) return hatalar.push({ satir, mesaj: `İsim ve okul en fazla ${ALAN_EN_COK} karakter` })
    satirlar.push({ ...r, satir })
  })
  if (satirlar.length > LISTE_EN_COK) hatalar.push({ satir: 0, mesaj: `En fazla ${LISTE_EN_COK} yarışmacı` })
  const sayac = new Map()
  for (const r of satirlar) if (r.sira !== null) sayac.set(r.sira, (sayac.get(r.sira) ?? 0) + 1)
  const tekrarlar = [...sayac].filter(([, n]) => n > 1).map(([k]) => k).sort((a, b) => a - b)
  return { satirlar, hatalar, tekrarlar }
}

// Listeyi veritabanındaki sırayla gösterir: numaralılar numaraya göre, numarasızlar altta yazıldığı sırayla (kararlı sıralama).
export function yarismaciSirala(liste) {
  return liste
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (a.r.sira ?? Infinity) - (b.r.sira ?? Infinity) || a.i - b.i)
    .map((x) => x.r)
}

// Kaydedilmiş liste -> metin kutusu satırları
export const yarismaciMetni = (liste) =>
  liste.map((r) => `${r.sira ? `${r.sira} ` : ''}${r.isim}${r.okul ? `, ${r.okul}` : ''}`).join('\n')

// Sahnedeki yarışmacıyı listede bulur (kimlik değişse de ad+okul eşleşmesiyle). Yoksa -1.
export function okuyanIndeksi(liste, okuyan) {
  if (!okuyan) return -1
  return liste.findIndex((r) => r.isim === okuyan.isim && (r.okul ?? '') === (okuyan.okul ?? ''))
}

// "Sonraki / Önceki yarışmacı" hedefi: sahnedeki yarışmacıdan, yoksa seçili satırdan, o da yoksa baştan başlar. Uçta null.
export function komsuYarismaci(liste, okuyanIdx, seciliIdx, yon) {
  if (!liste.length) return null
  const dayanak = okuyanIdx >= 0 ? okuyanIdx : seciliIdx
  if (yon === 'sonraki') {
    const i = dayanak >= 0 ? dayanak + 1 : 0
    return i < liste.length ? i : null
  }
  if (dayanak < 0) return null
  return dayanak > 0 ? dayanak - 1 : null
}

// Ad "Hafız" ile başlıyorsa unvanı ayırır: { unvan: 'Hafız', isim: 'Ali ÖRNEK' }. Başlamıyorsa (ya da yalnızca "Hafız" ise) unvan null, isim aynen kalır.
export function adParcala(ad) {
  const t = String(ad ?? '').trim()
  const m = t.match(/^(haf[ıiIİ]z)\s+(\S.*)$/iu)
  if (!m || !['hafız', 'hafiz'].includes(m[1].toLocaleLowerCase('tr-TR'))) return { unvan: null, isim: String(ad ?? '') }
  return { unvan: 'Hafız', isim: m[2].trim() }
}
