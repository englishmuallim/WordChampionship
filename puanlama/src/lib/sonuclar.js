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
  },
  {
    id: 2,
    ad: 'Boyacı Mahmut Ziylan İmam Hatip Ortaokulu',
    yarisma: 'İmam Hatip Ortaokulları Arası Hafızlık Yarışması',
    logo: 'okul-logo.png',
  },
  {
    id: 3,
    ad: 'Mahmudiye Anadolu İmam Hatip Lisesi',
    yarisma: 'İmam Hatip Liseleri Arası Kur’an-ı Kerim’i Güzel Okuma Yarışması',
    logo: 'Mahmudiye_logo.jpeg',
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
