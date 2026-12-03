// Kermes Fiş Sistemi: saf mantık (tarayıcıya ve veritabanına bağlı değildir; node --test ile sınanır).
import JsBarcode from 'jsbarcode'
import { csvOlustur } from './csv.js'

// ---------------------------------------------------------------------------------------------
// Sabitler (fişte görünen okul adı tek yerde)
// ---------------------------------------------------------------------------------------------
// Okul adı iki satır olarak (satır kırılması kesin; tarayıcıya bırakılmaz). OKUL_ADI tek satırlık biçimdir.
export const OKUL_ADI_SATIRLARI = ['Boyacı Mahmut Ziylan', 'İmam Hatip Ortaokulu']
export const OKUL_ADI = OKUL_ADI_SATIRLARI.join(' ')
export const FIS_ALT_BASLIK = 'Kermes Fişi'

export const DEGERLER = [5, 10, 20, 50, 100]
export const KAYNAKLAR = ['okuyucu', 'kamera', 'elle']
export const SAYFA_BASINA_FIS = 24 // A4: 4 sütun x 6 satır
export const ZAMAN_ASIMI_MS = 10000
export const GERI_ALMA_DAKIKA = 10 // veritabanındaki kermes_geri_alma_suresi() ile aynı olmalı

// Fiş zemin renkleri (açık tonlar; barkod bölgesi her zaman beyaz kalır): sarı, yeşil, mavi, şeftali, lavanta
export const DEGER_RENKLERI = { 5: '#fff2b3', 10: '#cfeecf', 20: '#cfe3ff', 50: '#ffd9b3', 100: '#e2d4f7' }

export const tl = (n) => `${Number(n ?? 0).toLocaleString('tr-TR')} ₺`

// ---------------------------------------------------------------------------------------------
// Kod doğrulama (8 hane: 7 rastgele + 1 Luhn kontrol basamağı; veritabanı ile aynı kural)
// ---------------------------------------------------------------------------------------------
export function luhnGecerli(kod) {
  if (typeof kod !== 'string' || !/^[0-9]+$/.test(kod)) return false
  let toplam = 0
  for (let i = 1; i <= kod.length; i++) {
    let hane = Number(kod[kod.length - i])
    if (i % 2 === 0) {
      hane *= 2
      if (hane > 9) hane -= 9
    }
    toplam += hane
  }
  return toplam % 10 === 0
}

// Okuyucu/klavye girdisindeki boşlukları (ve satır sonlarını) temizler
export const kodTemizle = (metin) => String(metin ?? '').replace(/\s+/g, '')

// { gecerli, kod, sonuc } — sonuc: 'gecersiz_format' | 'okuma_hatasi' (geçersizse)
export function kodDogrula(metin) {
  const kod = kodTemizle(metin)
  if (!/^[0-9]{8}$/.test(kod)) return { gecerli: false, kod, sonuc: 'gecersiz_format' }
  if (!luhnGecerli(kod)) return { gecerli: false, kod, sonuc: 'okuma_hatasi' }
  return { gecerli: true, kod, sonuc: null }
}

// Yazarken verilen ipucu (boşsa sorun yok)
export function kodIpucu(metin) {
  const kod = kodTemizle(metin)
  if (!kod) return ''
  if (!/^[0-9]*$/.test(kod)) return 'Yalnızca rakam yazılmalı.'
  if (kod.length > 8) return 'Numara 8 haneli olmalı.'
  if (kod.length === 8 && !luhnGecerli(kod)) return 'Okuma hatası: kontrol basamağı tutmuyor.'
  return ''
}

// Okutma kaynağı: tuş vuruşları çok hızlıysa USB okuyucu, değilse elle yazılmış sayılır.
// (Kamera ileride kendi onScan çağrısında 'kamera' bildirir.)
export function kaynakBelirle(tusZamanlari) {
  const n = tusZamanlari.length
  if (n < 6) return 'elle'
  const ortalama = (tusZamanlari[n - 1] - tusZamanlari[0]) / (n - 1)
  return ortalama <= 50 ? 'okuyucu' : 'elle'
}

// ---------------------------------------------------------------------------------------------
// Kamera okuma (saf yardımcılar; kamera/tarayıcı gerektirmez)
// ---------------------------------------------------------------------------------------------
export const KAMERA_BEKLEME_MS = 3000 // aynı kod bu süre içinde tekrar gelirse yok sayılır
export const KAMERA_ARALIK_MS = 100 // çözümleme denemeleri arası (yaklaşık 10 kare/sn)
export const KAMERA_KIRPMA_EN_FAZLA = 960 // kırpılan bölgenin en geniş kenarı (px); daha büyükse orantılı küçültülür

// Aynı kodun art arda (kamera saniyede birkaç kez yakalar) işlenmesini engeller.
// gec(kod, simdi) -> true: işle (kayda alınır), false: yok say. Süre, SON İŞLENEN okumadan itibaren sayılır;
// yok sayılan okuma süreyi uzatmaz (bağlantı hatasında fiş kamerada beklerse 3 sn sonra kendiliğinden yeniden denenir).
export function ciftOkumaKoruyucu(beklemeMs = KAMERA_BEKLEME_MS) {
  const son = new Map()
  return {
    gec(kod, simdi) {
      const onceki = son.get(kod)
      if (onceki !== undefined && simdi - onceki < beklemeMs) return false
      son.set(kod, simdi)
      for (const [k, t] of son) if (simdi - t >= beklemeMs) son.delete(k) // hafıza sınırlı kalsın
      return true
    },
    sifirla: () => son.clear(),
  }
}

// Okuma çerçevesi: görüntü kutusunun genişliğinin %55'i, en:boy = 1,6:1 (barkod 34 x 12,5 mm ve altındaki numara için;
// fişler tek tek kesildiğinden komşu fiş sorunu yok), kutunun tam ortasında. Çerçeve CSS'te (width %55, aspect-ratio 1,6/1)
// ve okuma bölgesi aşağıdaki fonksiyonda AYNI
// sabitlerle hesaplanır; kullanıcının gördüğü çerçeve ile okunan bölge birebir aynı yerdir.
export const KAMERA_CERCEVE_GENISLIK_ORANI = 0.55
export const KAMERA_CERCEVE_EN_BOY = 1.6

// Çerçevenin video karesindeki (GERÇEK çözünürlük) karşılığı.
// videoW/videoH: video.videoWidth/videoHeight (kameranın gerçek karesi). kutuW/kutuH: ekranda görünen <video> kutusunun
// boyutu (CSS px); video kutuyu object-fit: cover ile doldurur (orantılı büyütülür, taşan kısım kırpılır).
// Dönen sx, sy, sw, sh video piksel birimindedir; yoksa/geçersizse null.
export function kirpmaBolgesi({ videoW, videoH, kutuW, kutuH }) {
  if (!(videoW > 0 && videoH > 0 && kutuW > 0 && kutuH > 0)) return null
  const olcek = Math.max(kutuW / videoW, kutuH / videoH) // object-fit: cover
  const gorunenW = videoW * olcek
  const gorunenH = videoH * olcek
  const solKayma = (kutuW - gorunenW) / 2 // taşan kısım iki yandan eşit kırpılır (object-position: center)
  const ustKayma = (kutuH - gorunenH) / 2
  const cw = kutuW * KAMERA_CERCEVE_GENISLIK_ORANI
  const ch = cw / KAMERA_CERCEVE_EN_BOY
  if (ch > kutuH) return null // kutu çerçeveyi alamayacak kadar basık: okuma yapılmaz
  const cx = (kutuW - cw) / 2
  const cy = (kutuH - ch) / 2
  const sx = Math.max(0, (cx - solKayma) / olcek)
  const sy = Math.max(0, (cy - ustKayma) / olcek)
  const sw = Math.min(videoW - sx, cw / olcek)
  const sh = Math.min(videoH - sy, ch / olcek)
  return { sx, sy, sw, sh }
}

// İkinci emniyet: ZXing'in bulduğu barkodun konumu (result.getResultPoints()) okunan canvas'ta ORTADAKİ %50'lik bölgede
// (hem x hem y oranı 0,25 - 0,75, sınırlar dahil) değilse okuma kabul edilmez (çerçevenin kenarından görünen başka barkod).
// noktalar: { getX(), getY() } nesneleri (ZXing ResultPoint) ya da { x, y } nesneleri. Orta nokta = x'lerin ve y'lerin
// en küçük ile en büyüğünün ortası. Code128'de iki nokta döner (başlangıç ve bitiş deseni, taranan satırda):
//   - yatay barkod: x'ler barkodun iki ucu, y okunan satırdır (barkodun içinde) -> orta nokta barkodun orta çizgisi.
//   - ters (180°) barkod: ZXing noktaların x'ini canvas'a göre geri çevirir; kabul aralığı simetrik olduğundan sonuç aynı.
//   - dikey barkod: döndürülmüş canvas (genişlik/yükseklik yer değiştirmiş) ve onun koordinatları verilir; x taranan
//     çizgidir (barkodun kalınlığı içinde), y barkodun iki ucudur. Aralık simetrik olduğundan döndürme sonucu etkilemez.
// Nokta yoksa, beklenmedik biçimdeyse ya da boyut geçersizse false döner: okuma sessizce yok sayılır.
export const MERKEZ_ALT_ORAN = 0.25
export const MERKEZ_UST_ORAN = 0.75
export function merkezdeMi(noktalar, tuvalGenislik, tuvalYukseklik) {
  if (!Array.isArray(noktalar) || noktalar.length === 0) return false
  if (!(Number.isFinite(tuvalGenislik) && tuvalGenislik > 0)) return false
  if (!(Number.isFinite(tuvalYukseklik) && tuvalYukseklik > 0)) return false
  const al = (n, yontem, alan) => (typeof n?.[yontem] === 'function' ? n[yontem]() : n?.[alan])
  const xler = noktalar.map((n) => al(n, 'getX', 'x'))
  const yler = noktalar.map((n) => al(n, 'getY', 'y'))
  const sayi = (d) => d.every((v) => typeof v === 'number' && Number.isFinite(v))
  if (!sayi(xler) || !sayi(yler)) return false
  const ortaX = (Math.min(...xler) + Math.max(...xler)) / 2
  const ortaY = (Math.min(...yler) + Math.max(...yler)) / 2
  const icinde = (oran) => oran >= MERKEZ_ALT_ORAN && oran <= MERKEZ_UST_ORAN
  return icinde(ortaX / tuvalGenislik) && icinde(ortaY / tuvalYukseklik)
}

// Kasa/Sayım: okunan kod bu müşterinin / bu standın listesinde zaten var mı? (kaynak: Set ya da dizi)
export function listedeMi(kaynak, kod) {
  if (kaynak instanceof Set) return kaynak.has(kod)
  return (kaynak ?? []).some((f) => (typeof f === 'string' ? f : f?.kod) === kod)
}

export const TEKRAR_MESAJLARI = {
  sat: { baslik: 'ZATEN LİSTEDE', ayrinti: 'Bu fiş zaten bu müşterinin listesinde.' },
  say: { baslik: 'ZATEN SAYILDI (bu listede)', ayrinti: 'Bu fiş bu standda zaten sayıldı; tekrar eklenmedi.' },
}

// Kamerada okunan metin geçerli bir fiş kodu mu? Değilse null (yanlış okuma SESSİZCE yok sayılır).
export function kameraKodu(metin) {
  const d = kodDogrula(metin)
  return d.gecerli ? d.kod : null
}

export function kameraGuvenliMi({ isSecureContext, hostname }) {
  return Boolean(isSecureContext) || ['localhost', '127.0.0.1', '[::1]'].includes(hostname)
}

export const KAMERA_IZIN_MESAJI = 'Kamera izni verilmedi. Tarayıcı ayarlarından bu site için kamerayı etkinleştir.'
export const KAMERA_HTTPS_MESAJI = 'Kamera yalnızca güvenli bağlantıda (https) çalışır.'

// Kamera açılırken oluşan hatayı anlaşılır Türkçe mesaja çevirir
export function kameraHataMesaji(hata, { guvenli = true, mediaDevicesVar = true } = {}) {
  if (!guvenli) return KAMERA_HTTPS_MESAJI
  if (!mediaDevicesVar) return 'Bu tarayıcı kamera erişimini desteklemiyor.'
  switch (hata?.name) {
    case 'NotAllowedError':
    case 'PermissionDeniedError':
    case 'SecurityError':
      return KAMERA_IZIN_MESAJI
    case 'NotFoundError':
    case 'DevicesNotFoundError':
    case 'OverconstrainedError':
      return 'Kamera bulunamadı. Cihazda çalışan bir kamera olduğundan emin ol.'
    case 'NotReadableError':
    case 'TrackStartError':
    case 'AbortError':
      return 'Kamera açılamadı. Başka bir uygulama kullanıyor olabilir; onu kapatıp tekrar dene.'
    default:
      return 'Kamera açılamadı. Sayfayı yenileyip tekrar dene.'
  }
}

// getUserMedia kısıtları: arka kamera tercih edilir (olmazsa herhangi biri); çözünürlük 1280x720 civarı.
export function kameraKisitlari(deviceId = '') {
  const video = { width: { ideal: 1280 }, height: { ideal: 720 } }
  if (deviceId) video.deviceId = { exact: deviceId }
  else video.facingMode = { ideal: 'environment' }
  return { audio: false, video }
}

// ---------------------------------------------------------------------------------------------
// Sonuç kodları -> tür ve Türkçe mesaj
// ---------------------------------------------------------------------------------------------
// islem: 'sat' | 'say' | 'geriSat' | 'geriSay'
const GERI_ALMA_SONUCLARI = ['geri_alinamaz', 'yetkisiz_geri_alma', 'sure_doldu']

// 'ok' | 'uyari' | 'hata'
export function sonucTuru(sonuc, islem) {
  if (sonuc === 'ok') return 'ok'
  if (GERI_ALMA_SONUCLARI.includes(sonuc)) return 'uyari'
  if (islem === 'say' && sonuc === 'zaten_sayildi') return 'uyari'
  return 'hata'
}

const ORTAK_MESAJLAR = {
  bulunamadi: ['FİŞ BULUNAMADI', 'Bu numara sistemde yok.'],
  okuma_hatasi: ['OKUMA HATASI', 'Numara yanlış okundu (kontrol basamağı tutmuyor). Tekrar okutun.'],
  gecersiz_format: ['GEÇERSİZ NUMARA', 'Numara 8 haneli ve yalnızca rakam olmalı.'],
  geri_alinamaz: ['GERİ ALINAMAZ', 'Fişin şu anki durumu bu geri almaya uygun değil.'],
  yetkisiz_geri_alma: ['GERİ ALINAMAZ', 'Bu işlemi siz yapmadınız. Başkasının işlemini yalnızca yönetici geri alabilir.'],
  sure_doldu: ['GERİ ALMA SÜRESİ DOLDU', `Öğretmen yalnızca ${GERI_ALMA_DAKIKA} dakika içinde geri alabilir. Yönetici geri alabilir.`],
}

const ISLEME_OZEL = {
  sat: {
    ok: (d) => [`SATILDI ${tl(d)}`, 'Fiş müşteriye verilebilir.'],
    zaten_satildi: () => ['ZATEN SATILMIŞ', 'Bu fiş daha önce satılmış. Müşteriye vermeyin.'],
    zaten_sayildi: () => ['ZATEN SAYILMIŞ', 'Bu fiş standda toplanıp sayılmış. Müşteriye vermeyin.'],
  },
  say: {
    ok: (d) => [`SAYILDI ${tl(d)}`, 'Fiş stand toplamına eklendi.'],
    supheli: () => ['ŞÜPHELİ: bu fiş satılmamış', 'Kasadan satılmamış bir fiş standa gelmiş. Sayıma katılmadı, kaydı tutuldu.'],
    zaten_sayildi: () => ['ZATEN SAYILDI', 'Bu fiş daha önce sayılmış. Tekrar eklenmedi.'],
    zaten_satildi: () => ['BEKLENMEYEN DURUM', 'Fişin durumu uygun değil.'],
  },
  geriSat: { ok: (d) => ['SATIŞ GERİ ALINDI', `${tl(d)} değerindeki fiş yeniden satılabilir.`] },
  geriSay: { ok: (d) => ['SAYIM GERİ ALINDI', `${tl(d)} değerindeki fiş standdan düşüldü.`] },
}

export const AG_HATASI_MESAJI = ['OKUTULAMADI, TEKRAR OKUT', 'Bağlantı yok ya da sunucu cevap vermedi. Fiş işlenmemiş olabilir; tekrar okutun.']

// { baslik, ayrinti }
export function sonucMesaji(sonuc, { islem = 'sat', deger = 0 } = {}) {
  const ozel = ISLEME_OZEL[islem]?.[sonuc]
  if (ozel) {
    const [baslik, ayrinti] = ozel(deger)
    return { baslik, ayrinti }
  }
  const ortak = ORTAK_MESAJLAR[sonuc]
  if (ortak) return { baslik: ortak[0], ayrinti: ortak[1] }
  return { baslik: 'BEKLENMEYEN SONUÇ', ayrinti: 'Sunucudan tanınmayan bir cevap geldi. Tekrar deneyin.' }
}

// ---------------------------------------------------------------------------------------------
// İstek yönetimi: sıralı kuyruk ve zaman aşımı
// ---------------------------------------------------------------------------------------------
// İsteklerin SIRASI bozulmasın diye bir seferde yalnızca biri işlenir; ekleme anında döner (girdiyi bekletmez).
// isle(oge) hata fırlatsa bile kuyruk durmaz. onSayi(n): bekleyen + işlenen sayısı.
export function siraliKuyruk(isle, onSayi = () => {}) {
  let zincir = Promise.resolve()
  let sayi = 0
  return {
    ekle(oge) {
      sayi += 1
      onSayi(sayi)
      zincir = zincir
        .then(() => isle(oge))
        .catch(() => {})
        .then(() => {
          sayi -= 1
          onSayi(sayi)
        })
      return zincir
    },
    sayi: () => sayi,
  }
}

export class ZamanAsimiHatasi extends Error {
  constructor() {
    super('zaman asimi')
    this.name = 'ZamanAsimiHatasi'
  }
}

// fn(signal) belirtilen sürede bitmezse isteği iptal eder ve ZamanAsimiHatasi fırlatır.
export async function zamanAsimli(fn, ms = ZAMAN_ASIMI_MS) {
  const kontrol = new AbortController()
  let zamanlayici
  const zaman = new Promise((_, reddet) => {
    zamanlayici = setTimeout(() => {
      kontrol.abort()
      reddet(new ZamanAsimiHatasi())
    }, ms)
  })
  try {
    return await Promise.race([fn(kontrol.signal), zaman])
  } finally {
    clearTimeout(zamanlayici)
  }
}

// ---------------------------------------------------------------------------------------------
// Toplamlar
// ---------------------------------------------------------------------------------------------
export const listeToplami = (liste) => liste.reduce((t, f) => t + Number(f.deger ?? 0), 0)

// kermes_rapor().degerler -> toplam satırı
export function degerlerToplami(degerler) {
  const t = { basilan: 0, satilan: 0, sayilan: 0, basilan_tl: 0, satilan_tl: 0, sayilan_tl: 0 }
  for (const d of degerler ?? []) for (const k of Object.keys(t)) t[k] += Number(d[k] ?? 0)
  return t
}

export function zamanYaz(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  return d.toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul', dateStyle: 'short', timeStyle: 'medium' })
}

// ---------------------------------------------------------------------------------------------
// Yazdırma: sıralama, sayfalama, barkod
// ---------------------------------------------------------------------------------------------
// Önce değere, sonra koda göre (aynı değerli fişler yan yana basılır)
export const fisleriSirala = (fisler) =>
  [...fisler].sort((a, b) => a.denomination - b.denomination || (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))

export const sayfaSayisi = (fisAdedi, sayfaBasi = SAYFA_BASINA_FIS) => Math.ceil(fisAdedi / sayfaBasi)

// baslaSayfa: 1'den başlar. kacSayfa: boş/null = sona kadar. Her sayfa en çok sayfaBasi fiştir.
export function sayfalaraBol(fisler, { baslaSayfa = 1, kacSayfa = null, sayfaBasi = SAYFA_BASINA_FIS } = {}) {
  const bas = Math.max(1, Math.floor(Number(baslaSayfa) || 1))
  const toplam = sayfaSayisi(fisler.length, sayfaBasi)
  const adet = kacSayfa === null || kacSayfa === '' ? toplam : Math.max(0, Math.floor(Number(kacSayfa) || 0))
  const sayfalar = []
  for (let s = bas; s < bas + adet && s <= toplam; s++) {
    sayfalar.push(fisler.slice((s - 1) * sayfaBasi, s * sayfaBasi))
  }
  return sayfalar
}

// Code128 (sekiz haneli sayı için otomatik Code C). Çıktı, 1'lerin (çubuk) ardışık dizileri:
// { modul: toplam modül sayısı, cubuklar: [[baslangic, genislik], ...] }. Kenar boşluğu (quiet zone) YOKTUR;
// yazdırma düzeni bunu beyaz bir zeminle ekler.
export function barkodCubuklari(kod) {
  const nesne = {}
  JsBarcode(nesne, kod, { format: 'CODE128', margin: 0, displayValue: false })
  const veri = (nesne.encodings ?? []).map((e) => e.data).join('')
  const cubuklar = []
  let i = 0
  while (i < veri.length) {
    if (veri[i] === '1') {
      let j = i
      while (j < veri.length && veri[j] === '1') j++
      cubuklar.push([i, j - i])
      i = j
    } else i++
  }
  return { modul: veri.length, cubuklar }
}

// ---------------------------------------------------------------------------------------------
// Fiş kod listesi: CSV indirme, hariç tutma listesi yükleme (yalnızca yönetici / Fiş Yazdır)
// Bu kodlar GEÇERLİ FİŞ KODLARIDIR: depoya yazılmaz, yalnızca bellekte tutulur.
// ---------------------------------------------------------------------------------------------
// kermes_kodlari_getir çıktısının eksiksiz ve tutarlı olduğunu denetler: boş değil, her kod geçerli, kodlar
// kesin artan sırada (tekrar yok, sayfalama atlaması/çift sayma yok). Biri bozuksa indirme YAPILMAMALIDIR.
export function kodlarTamMi(fisler) {
  if (!Array.isArray(fisler) || fisler.length === 0) return { tamam: false, neden: 'bos' }
  let onceki = ''
  for (const f of fisler) {
    if (!kodDogrula(f?.code).gecerli) return { tamam: false, neden: 'gecersiz_kod' }
    if (!(f.code > onceki)) return { tamam: false, neden: 'sira_veya_tekrar' }
    onceki = f.code
  }
  return { tamam: true, neden: '' }
}

// { 5: n, 10: n, 20: n, 50: n, 100: n, diger: n, toplam: n }
export function degerAdetleri(fisler) {
  const t = { diger: 0, toplam: 0 }
  for (const d of DEGERLER) t[d] = 0
  for (const f of fisler ?? []) {
    if (DEGERLER.includes(f.denomination)) t[f.denomination] += 1
    else t.diger += 1
    t.toplam += 1
  }
  return t
}

// Başlık satırı + kod, deger, durum. (Excel için BOM, ; ayırıcı, CRLF: csv.js ile aynı biçim)
export function kodlarCsv(fisler) {
  return csvOlustur(
    [{ ad: 'kod' }, { ad: 'deger', sayi: true }, { ad: 'durum' }],
    (fisler ?? []).map((f) => [f.code, Number(f.denomination), f.status])
  )
}

// kermes-kodlar-YYYY-MM-DD-SSDD.csv (SSDD = saat ve dakika, yerel saat)
export function kodDosyaAdi(tarih = new Date()) {
  const iki = (n) => String(n).padStart(2, '0')
  return `kermes-kodlar-${tarih.getFullYear()}-${iki(tarih.getMonth() + 1)}-${iki(tarih.getDate())}-${iki(tarih.getHours())}${iki(tarih.getMinutes())}.csv`
}

function hucreTemizle(hucre) {
  let t = String(hucre ?? '').trim()
  if (t.length >= 2 && t.startsWith('"') && t.endsWith('"')) t = t.slice(1, -1).replace(/""/g, '"')
  return t.replace(/^'/, '').replace(/\s+/g, '')
}

// Yüklenen CSV'yi ayrıştırır (tarayıcıda; hiçbir yere gönderilmez). Ayırıcı ; , ya da sekme; CRLF/LF/CR; UTF-8 BOM olabilir.
// "kod" (ya da "code") başlıklı sütun varsa o sütun, yoksa İLK sütun kod sayılır (başlıksız dosya: ilk satır da veridir).
// Yalnızca 8 haneli ve Luhn'u geçen kodlar alınır.
// Dönen: { kodlar: Set, satir (veri satırı), gecerli (benzersiz geçerli kod), tekrar, gecersiz, baslikVar }
export function kodListesiAyristir(metin) {
  const satirlar = String(metin ?? '')
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .filter((s) => s.trim() !== '')
  const kodlar = new Set()
  let tekrar = 0
  let gecersiz = 0
  let baslikVar = false
  let kolon = 0
  let veri = satirlar
  if (satirlar.length > 0) {
    const ilk = satirlar[0].split(/[;,\t]/).map((h) => hucreTemizle(h).toLowerCase())
    const i = ilk.findIndex((h) => h === 'kod' || h === 'code')
    if (i >= 0) {
      baslikVar = true
      kolon = i
      veri = satirlar.slice(1)
    }
  }
  for (const satir of veri) {
    const d = kodDogrula(hucreTemizle(satir.split(/[;,\t]/)[kolon]))
    if (!d.gecerli) gecersiz += 1
    else if (kodlar.has(d.kod)) tekrar += 1
    else kodlar.add(d.kod)
  }
  return { kodlar, satir: veri.length, gecerli: kodlar.size, tekrar, gecersiz, baslikVar }
}

// Sunucudan gelen (değer/durum filtresinden geçmiş) liste, sıralama ve sayfalara bölmeden ÖNCE bu kodlardan arındırılır.
// Dönen: { kalan, cikarilan }. Kod listesi yoksa/boşsa liste aynen döner.
export function haricTut(fisler, haricKodlar) {
  if (!haricKodlar || haricKodlar.size === 0) return { kalan: fisler, cikarilan: 0 }
  const kalan = fisler.filter((f) => !haricKodlar.has(f.code))
  return { kalan, cikarilan: fisler.length - kalan.length }
}

// ---------------------------------------------------------------------------------------------
// CSV (rapor)
// ---------------------------------------------------------------------------------------------
export function standCsv(standlar) {
  return csvOlustur(
    [{ ad: 'Stand' }, { ad: 'Durum' }, { ad: 'Fiş adedi', sayi: true }, { ad: 'Ciro (₺)', sayi: true }],
    (standlar ?? []).map((s) => [s.ad, s.aktif ? 'Aktif' : 'Pasif', Number(s.adet), Number(s.ciro)])
  )
}

// kermes_rapor().degerler -> CSV (değer başına satır + toplam satırı)
export function degerCsv(degerler) {
  const t = degerlerToplami(degerler)
  const satir = (ad, d) => [ad, d.basilan, d.satilan, d.sayilan, d.basilan_tl, d.satilan_tl, d.sayilan_tl].map((v, i) => (i === 0 ? v : Number(v)))
  return csvOlustur(
    [
      { ad: 'Değer' },
      { ad: 'Basılan', sayi: true },
      { ad: 'Satılan', sayi: true },
      { ad: 'Sayılan', sayi: true },
      { ad: 'Basılan (₺)', sayi: true },
      { ad: 'Satılan (₺)', sayi: true },
      { ad: 'Sayılan (₺)', sayi: true },
    ],
    [...(degerler ?? []).map((d) => satir(`${d.deger} ₺`, d)), satir('Toplam', t)]
  )
}

export function supheliCsv(supheliler) {
  return csvOlustur(
    [{ ad: 'Zaman' }, { ad: 'Fiş numarası' }, { ad: 'Stand' }, { ad: 'Kullanıcı' }, { ad: 'Kaynak' }],
    (supheliler ?? []).map((s) => [zamanYaz(s.zaman), s.kod, s.stand ?? '', s.kullanici ?? '', s.kaynak])
  )
}

export const csvAdi = (tur) => `kermes-${tur}-${new Date().toISOString().slice(0, 10)}.csv`
