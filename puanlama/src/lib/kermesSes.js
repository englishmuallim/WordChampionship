// Kermes sesleri (Web Audio; ses dosyası gerekmez). Tarayıcılar ilk kullanıcı etkileşiminden önce ses çalmaz:
// "Sesi aç" düğmesi sesiAc() çağırır. Tüm sesler bu tek ses sisteminden çalar.
let baglam = null
let ana = null // ana ses seviyesi (sıkıştırıcıyla birlikte: yüksek sesler bozulmasın)

export function sesDestekleniyor() {
  return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext)
}

export async function sesiAc() {
  if (!sesDestekleniyor()) return false
  if (!baglam) {
    baglam = new (window.AudioContext || window.webkitAudioContext)()
    const sikistirici = baglam.createDynamicsCompressor()
    ana = baglam.createGain()
    ana.gain.value = 1
    ana.connect(sikistirici).connect(baglam.destination)
  }
  if (baglam.state === 'suspended') await baglam.resume().catch(() => {})
  bip() // açılışta duyulan onay sesi
  return baglam.state === 'running'
}

export const sesAcikMi = () => Boolean(baglam && baglam.state === 'running')

// Ani başlangıç, düz seviye, kısa sönüm: "kısık" değil net ve yüksek duyulur.
function nota(frekans, baslangic, sure, seviye, tur) {
  if (!sesAcikMi()) return
  const t = baglam.currentTime + baslangic
  const osc = baglam.createOscillator()
  const kazanc = baglam.createGain()
  osc.type = tur
  osc.frequency.value = frekans
  kazanc.gain.setValueAtTime(0.0001, t)
  kazanc.gain.linearRampToValueAtTime(seviye, t + 0.005)
  kazanc.gain.setValueAtTime(seviye, t + sure * 0.75)
  kazanc.gain.linearRampToValueAtTime(0.0001, t + sure)
  osc.connect(kazanc).connect(ana)
  osc.start(t)
  osc.stop(t + sure + 0.02)
}

// Başarı: tek, tiz, yüksek bip (1200 Hz kare dalga, 150 ms)
export const bip = () => nota(1200, 0, 0.15, 0.7, 'square')

// Hata: iki ALÇAK ve uzun ton (başarıdan açıkça farklı)
export const hataSesi = () => {
  nota(220, 0, 0.3, 0.8, 'sawtooth')
  nota(165, 0.34, 0.45, 0.8, 'sawtooth')
}

// Uyarı (örn. zaten sayıldı): orta seviyede iki kısa ton
export const uyariSesi = () => {
  nota(660, 0, 0.14, 0.7, 'square')
  nota(520, 0.18, 0.14, 0.7, 'square')
}

// Yumuşak, çok kısa bilgi sesi (örn. fiş zaten listede): alarm değildir
export const yumusakUyari = () => nota(700, 0, 0.09, 0.22, 'sine')

// ŞÜPHELİ (sayımda satılmamış fiş): üç kez tiz-pes alarm
export const supheliSesi = () => {
  for (let i = 0; i < 3; i++) {
    nota(1000, i * 0.32, 0.14, 0.8, 'square')
    nota(450, i * 0.32 + 0.15, 0.14, 0.8, 'square')
  }
}

export function titret(desen) {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(desen)
  } catch {
    /* titreşim desteklenmiyor */
  }
}
export const titretOk = () => titret(80)
export const titretHata = () => titret([220, 90, 220])
