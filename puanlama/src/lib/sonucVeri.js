import { supabase } from './supabase'
import { hataMetni } from './hatalar'
import { zamanAsimli } from './kermes'

// Yarışma sonuçları veri erişimi (yalnızca supabase.rpc). Her çağrı { ok, data } ya da { ok:false, ag?, mesaj } döner.
// ag: bağlantı yok ya da zaman aşımı (işlem sunucuya ulaşmış OLABİLİR).
async function cagir(ad, parametreler = {}, ms = 8000) {
  try {
    const { data, error } = await zamanAsimli((signal) => supabase.rpc(ad, parametreler).abortSignal(signal), ms)
    if (error) {
      if (!error.code) return { ok: false, ag: true, mesaj: 'Bağlantı hatası.' }
      if (error.code === '22023') return { ok: false, mesaj: error.message }
      if (error.code === 'PGRST202' || error.code === '42883') {
        return { ok: false, mesaj: 'Veritabanında 10_yarisma_sonuclari.sql henüz çalıştırılmamış.' }
      }
      return { ok: false, mesaj: hataMetni(error) }
    }
    return { ok: true, data }
  } catch {
    return { ok: false, ag: true, mesaj: 'Bağlantı hatası ya da zaman aşımı.' }
  }
}

export const sahneDurum = () => cagir('wc_sahne_durum', {}, 5000)
export const sonucOku = () => cagir('wc_sonuc_oku')
export const sonucIsimYaz = (yarisma, derece, isim, okul) =>
  cagir('wc_sonuc_isim_yaz', { p_yarisma: yarisma, p_derece: derece, p_isim: isim, p_okul: okul })
export const sonucKurumYaz = (kurum) => cagir('wc_sonuc_kurum_yaz', { p_kurum: kurum })
export const sonucAdimGit = (adim) => cagir('wc_sonuc_adim_git', { p_adim: adim })
export const sonucTemizle = () => cagir('wc_sonuc_temizle')
