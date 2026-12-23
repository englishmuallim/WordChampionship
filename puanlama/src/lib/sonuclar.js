// Yarışma sonuçları töreni (reji + sahne): saf mantık. Arayüz ve veritabanı çağrısı içermez.

export const YARISMALAR = [
  'Genç Sada Hafızlık Yarışması – İHO',
  'Genç Sada Hafızlık Yarışması – AİHL',
  'Genç Sada Kur’an-ı Kerim’i Güzel Okuma Yarışması – AİHL',
]
export const DERECE = ['Birinci', 'İkinci', 'Üçüncü']

// Her yarışma 5 adım: başlık, 3., 2., 1., kürsü. Sıra veritabanındaki wc_sonuc_adim_git ile aynıdır.
export const ADIMLAR = YARISMALAR.flatMap((_, y) => [
  { tur: 'baslik', y },
  { tur: 'kisi', y, sira: 3 },
  { tur: 'kisi', y, sira: 2 },
  { tur: 'kisi', y, sira: 1 },
  { tur: 'kursu', y },
])
export const SON_ADIM = ADIMLAR.length - 1

export const anahtar = (y, sira) => `${y}_${sira}` // y: 0..2, sira: 1..3

export function adimEtiketi(i) {
  if (i < 0) return 'Bekleme ekranı'
  const a = ADIMLAR[i]
  if (!a) return '—'
  const n = a.tur === 'baslik' ? 'Başlık' : a.tur === 'kursu' ? 'Kürsü (üçü birden)' : `${a.sira}. açıklanıyor`
  return `${a.y + 1}. yarışma – ${n}`
}

export const sonrakiEtiketi = (i) => (i + 1 <= SON_ADIM ? adimEtiketi(i + 1) : 'son ekran')

// İsmi boş kalan dereceler (1..3). adim bekleme ekranıysa boş liste.
export function bosDereceler(kisiler, adim) {
  if (adim < 0 || !ADIMLAR[adim]) return []
  const y = ADIMLAR[adim].y
  return [1, 2, 3].filter((s) => !String(kisiler[anahtar(y, s)]?.isim ?? '').trim())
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

// Katılımcı listesi metni ("Ad Soyad - Okul" satırları) -> Map(ad -> okul)
export function listeAyristir(metin) {
  const harita = new Map()
  for (const satir of String(metin ?? '').split('\n').map((s) => s.trim()).filter(Boolean)) {
    const [isim, ...okul] = satir.split(/\s+[-–]\s+|\t/)
    if (isim.trim()) harita.set(isim.trim(), okul.join(' - ').trim())
  }
  return harita
}
