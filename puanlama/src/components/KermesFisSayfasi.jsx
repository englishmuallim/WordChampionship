import { memo } from 'react'
import logo from '../assets/okul-logo.png'
import { DEGER_RENKLERI, FIS_ALT_BASLIK, OKUL_ADI_SATIRLARI, barkodCubuklari, tl } from '../lib/kermes'

// Tek bir fiş. Yerleşim (mm), A4'te 4 x 6 ızgara, fiş ~48,5 x 47,5 mm:
//   üst şerit : logo (12 mm yüksekliğinde beyaz daire) + okul adı ve "Kermes Fişi"
//   orta      : değer (büyük)
//   alt panel : BEYAZ zeminli barkod bölgesi = sol/sağ boşluk (quiet zone, 5 mm) + barkod (34 mm x 12,5 mm) + numara
// Logo yalnızca üst şeritte durur; barkod panelinin ve boş alanının dışındadır, çakışamaz.
// Tüm fişler AYNI logo adresini kullanır (tarayıcı bir kez yükler, her fişe kopya gömülmez).
const BARKOD_MODUL = 79 // 8 haneli sayı için Code128-C

function Barkod({ kod }) {
  const { modul, cubuklar } = barkodCubuklari(kod)
  const d = cubuklar.map(([x, w]) => `M${x} 0h${w}v1h-${w}z`).join('')
  return (
    <svg
      className="fis-barkod"
      viewBox={`0 0 ${modul} 1`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      role="img"
      aria-label={`Barkod ${kod}`}
    >
      <path d={d} fill="#000" />
    </svg>
  )
}

export const FisKutusu = memo(function FisKutusu({ fis }) {
  return (
    <div className="fis" data-deger={fis.denomination} style={{ background: DEGER_RENKLERI[fis.denomination] }}>
      <div className="fis-ust">
        <span className="fis-logo">
          <img src={logo} alt="" />
        </span>
        <span className="fis-okul">
          {OKUL_ADI_SATIRLARI.map((satir) => (
            <b key={satir}>{satir}</b>
          ))}
          <i>{FIS_ALT_BASLIK}</i>
        </span>
      </div>
      <div className="fis-deger">{tl(fis.denomination)}</div>
      <div className="fis-panel">
        <Barkod kod={fis.code} />
        <div className="fis-numara">{fis.code}</div>
      </div>
    </div>
  )
})

export { BARKOD_MODUL }

// Bir A4 sayfası (en çok 24 fiş)
export const FisSayfasi = memo(function FisSayfasi({ fisler }) {
  return (
    <section className="fis-sayfa">
      {fisler.map((f) => (
        <FisKutusu key={f.code} fis={f} />
      ))}
    </section>
  )
})
