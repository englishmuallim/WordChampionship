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
        return { ok: false, mesaj: 'Veritabanında 10, 11 ve 12 numaralı SQL dosyaları (10_yarisma_sonuclari.sql, 11_tek_yarisma.sql, 12_yarismaci_listesi.sql) henüz çalıştırılmamış.' }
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
export const sonucIsimYaz = (derece, isim, okul) => cagir('wc_sonuc_isim_yaz', { p_derece: derece, p_isim: isim, p_okul: okul })
export const sonucBasliklarYaz = (vurgulu, yarismaAdi, altSatir, okul) =>
  cagir('wc_sonuc_basliklar_yaz', { p_vurgulu: vurgulu, p_yarisma_adi: yarismaAdi, p_alt_satir: altSatir, p_okul: okul })
export const sonucAdimGit = (adim) => cagir('wc_sonuc_adim_git', { p_adim: adim })
export const sonucYeniYarisma = () => cagir('wc_sonuc_yeni_yarisma')
export const sonucListeOku = () => cagir('wc_sonuc_liste_oku')
export const sonucListeYaz = (satirlar) =>
  cagir('wc_sonuc_liste_yaz', { p_liste: satirlar.map((r) => ({ sira: r.sira, isim: r.isim, okul: r.okul })) }, 15000)
export const sonucYarismaciGetir = (id) => cagir('wc_sonuc_yarismaci_getir', { p_id: id })
export const sonucHafizYaz = (hafiz) => cagir('wc_sonuc_hafiz_yaz', { p_hafiz: hafiz })
