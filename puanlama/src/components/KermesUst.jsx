import { Link, NavLink } from 'react-router-dom'
import { useAuth } from '../lib/auth'

const SEKMELER = [
  { ad: 'Kasa', yol: '/kermes/kasa' },
  { ad: 'Sayım', yol: '/kermes/sayim' },
  { ad: 'Rapor', yol: '/kermes/rapor' },
  { ad: 'Fiş Üret', yol: '/kermes/uret', yalnizcaYonetici: true },
]

// Kermes sayfalarının ortak üst çubuğu ve sekmeleri
export default function KermesUst({ sagTaraf = null }) {
  const { staff } = useAuth()
  const sekmeler = SEKMELER.filter((s) => !s.yalnizcaYonetici || staff.role === 'admin')
  return (
    <header className="mb-4 border-b border-gray-700 pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h1 className="text-2xl font-extrabold text-blue-400">Kermes Fişleri</h1>
        <div className="flex items-center gap-3 text-sm text-gray-400">
          {sagTaraf}
          <span>{staff.full_name}</span>
          <Link to="/" className="underline text-blue-300">
            Ana sayfa
          </Link>
        </div>
      </div>
      <nav className="flex gap-2 overflow-x-auto" aria-label="Kermes sekmeleri">
        {sekmeler.map((s) => (
          <NavLink
            key={s.yol}
            to={s.yol}
            className={({ isActive }) =>
              `shrink-0 px-5 py-3 rounded-lg font-bold text-lg border ${
                isActive ? 'bg-blue-600 border-blue-400 text-white' : 'bg-gray-800 border-gray-600 text-gray-300 hover:bg-gray-700'
              }`
            }
          >
            {s.ad}
          </NavLink>
        ))}
      </nav>
    </header>
  )
}
