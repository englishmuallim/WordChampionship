// Tören sesi (Web Audio; ses dosyası yok). Yalnızca sahne sayfası kullanır. Tarayıcılar ses için kullanıcı tıklaması ister:
// "Sesi aç ve tam ekran" düğmesi sesiAc() çağırır.
let baglam = null
let calan = null // çalan davulun { dur() } nesnesi

export function sesDestekleniyor() {
  return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext)
}

export async function sesiAc() {
  if (!sesDestekleniyor()) return false
  if (!baglam) baglam = new (window.AudioContext || window.webkitAudioContext)()
  if (baglam.state === 'suspended') await baglam.resume().catch(() => {})
  return baglam.state === 'running'
}

export const sesAcikMi = () => Boolean(baglam && baglam.state === 'running')

// Davul + 4 notalık fanfar: örnekteki ses (toplam yaklaşık 4 sn). Ses kapalıysa sessizce hiçbir şey yapmaz.
export function davulCal() {
  davulDurdur()
  if (!sesAcikMi()) return
  try {
    const t = baglam.currentTime
    const cikis = baglam.createGain()
    cikis.gain.value = 1
    cikis.connect(baglam.destination)
    const kaynaklar = []
    const tampon = baglam.createBuffer(1, Math.floor(baglam.sampleRate * 0.06), baglam.sampleRate)
    const d = tampon.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length)
    for (let z = 0; z < 2.2; z += 0.055) {
      const k = baglam.createBufferSource()
      const g = baglam.createGain()
      k.buffer = tampon
      g.gain.value = 0.08 + z * 0.12
      k.connect(g).connect(cikis)
      k.start(t + z)
      kaynaklar.push(k)
    }
    ;[523, 659, 784, 1047].forEach((f, i) => {
      const o = baglam.createOscillator()
      const g = baglam.createGain()
      o.type = 'triangle'
      o.frequency.value = f
      const b = t + 2.2 + i * 0.12
      g.gain.setValueAtTime(0.25, b)
      g.gain.exponentialRampToValueAtTime(0.001, b + 1.6)
      o.connect(g).connect(cikis)
      o.start(b)
      o.stop(b + 1.7)
      kaynaklar.push(o)
    })
    calan = {
      dur() {
        try {
          cikis.gain.value = 0
          cikis.disconnect()
          kaynaklar.forEach((k) => {
            try {
              k.stop()
            } catch {
              /* zaten durmuş */
            }
          })
        } catch {
          /* yoksay */
        }
      },
    }
  } catch {
    /* ses hatası töreni durdurmamalı */
  }
}

export function davulDurdur() {
  if (calan) calan.dur()
  calan = null
}
