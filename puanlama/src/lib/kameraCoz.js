import { HTMLCanvasElementLuminanceSource } from '@zxing/browser'
import { BinaryBitmap, Code128Reader, DecodeHintType, HybridBinarizer } from '@zxing/library'

// Kırpılan canvas'tan Code128 çözer (yalnızca CODE_128).
//
// NEDEN BROWSER'IN decodeFromCanvas'I DEĞİL: @zxing/browser 0.2.1'de HTMLCanvasElementLuminanceSource.rotate() hiç
// çalışmıyor (tempCanvasElement alanı null yerine undefined kalıyor, "Could not create a Canvas element." hatası fırlatıyor;
// üstelik genişlik/yükseklik de güncellenmiyor). TRY_HARDER açıkken ZXing 90° döndürmeyi her başarısız karede dener, hata
// MultiFormatReader'da yakalanıp her karede console.warn olarak basılır ve dikey barkod okunamaz.
// Bu yüzden ZXing'in döndürmesi kapatılır (isRotateSupported = false) ve dikey barkod için döndürmeyi BİZ yaparız.
// ZXing'in kendi 180° denemesi (satırı ters çevirip okuma) ise çalışır ve açık kalır.
//
// NEDEN MultiFormatReader DEĞİL: @zxing/library 0.23'te MultiFormatReader, "barkod yok" (NotFoundException) durumunu bile
// "ReaderException değil" diye console.warn ile basıyor; kamera saniyede ~10 kez bakınca konsol sürekli dolar. Yalnızca
// CODE_128 okuduğumuz için doğrudan Code128Reader kullanılır (aynı satır tarama, ters okuma ve TRY_HARDER mantığı).
export function kodCozucuOlustur() {
  const ipuclari = new Map([[DecodeHintType.TRY_HARDER, true]])
  const okuyucu = new Code128Reader()

  function tekDene(tuval) {
    const kaynak = new HTMLCanvasElementLuminanceSource(tuval)
    kaynak.isRotateSupported = () => false
    return okuyucu.decode(new BinaryBitmap(new HybridBinarizer(kaynak)), ipuclari)
  }

  // tuval: kırpılan bölge. donmusTuval: 90° döndürülmüş kopya için yeniden kullanılan canvas.
  // dikeyDene: true ise yatay okuma başarısız olunca barkod 90° döndürülüp bir kez daha denenir.
  // Dönen: { sonuc, tuval } (sonuc.getResultPoints() ilgili `tuval` koordinatlarındadır) ya da null.
  return function coz(tuval, donmusTuval, dikeyDene) {
    try {
      return { sonuc: tekDene(tuval), tuval }
    } catch {
      /* yatay (0° ve 180°) okunamadı */
    }
    if (!dikeyDene || !donmusTuval) return null
    try {
      tuvaliDondur90(tuval, donmusTuval)
      return { sonuc: tekDene(donmusTuval), tuval: donmusTuval }
    } catch {
      return null
    }
  }
}

// kaynak canvas'ı saat yönünün tersine 90° döndürüp hedefe çizer (hedef: yeni genişlik = kaynak yüksekliği).
// Nokta (x, y) -> (y, kaynakGenişliği - 1 - x). Dikey barkodun hem 90° hem 270° hali yatay olur
// (ZXing satırı ters çevirerek diğer yönü de dener).
export function tuvaliDondur90(kaynak, hedef) {
  hedef.width = kaynak.height
  hedef.height = kaynak.width
  const g = hedef.getContext('2d', { willReadFrequently: true })
  g.save?.()
  g.translate(0, kaynak.width)
  g.rotate(-Math.PI / 2)
  g.drawImage(kaynak, 0, 0)
  g.restore?.()
}
