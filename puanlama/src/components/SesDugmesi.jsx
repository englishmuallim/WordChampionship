import { useEffect, useState } from 'react'
import { sesAcikMi, sesiAc, sesDestekleniyor } from '../lib/kermesSes'

// "Sesi aç": tarayıcı ilk etkileşimden önce ses çalmaz. Açıkken yeşil gösterilir.
export default function SesDugmesi({ sonra }) {
  const [acik, setAcik] = useState(sesAcikMi())
  useEffect(() => setAcik(sesAcikMi()), [])
  if (!sesDestekleniyor()) return <span className="text-xs text-gray-500">Bu tarayıcıda ses yok</span>
  return (
    <button
      type="button"
      onClick={async () => {
        setAcik(await sesiAc())
        sonra?.()
      }}
      className={`px-4 py-2 rounded-lg font-bold border ${
        acik ? 'bg-green-900/50 border-green-700 text-green-300' : 'bg-amber-500 border-amber-300 text-black animate-pulse'
      }`}
    >
      {acik ? '🔊 Ses açık' : '🔇 Sesi aç'}
    </button>
  )
}
