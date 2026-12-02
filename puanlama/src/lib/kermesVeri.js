import { supabase } from './supabase'
import { hataMetni } from './hatalar'
import { zamanAsimli } from './kermes'

// Kermes veri erişimi (yalnızca supabase.rpc ve kermes_stands). Her çağrı { ok, data } ya da { ok:false, ag, mesaj } döner.
// ag: bağlantı yok ya da zaman aşımı (işlem sunucuya ulaşmış OLABİLİR; arayüz bunu "tekrar okut" diye gösterir).

async function cagir(ad, parametreler, ms = 10000) {
  try {
    const { data, error } = await zamanAsimli((signal) => supabase.rpc(ad, parametreler).abortSignal(signal), ms)
    if (error) {
      if (!error.code) return { ok: false, ag: true, mesaj: 'Bağlantı hatası.' } // PostgREST hatalarının kodu vardır
      if (error.code === '22023') return { ok: false, mesaj: error.message } // kendi Türkçe parametre mesajlarımız
      return { ok: false, mesaj: hataMetni(error) }
    }
    return { ok: true, data }
  } catch {
    return { ok: false, ag: true, mesaj: 'Bağlantı hatası ya da zaman aşımı.' }
  }
}

export const kermesSat = (kod, kaynak) => cagir('kermes_sat', { p_code: kod, p_kaynak: kaynak })
export const kermesSay = (kod, standId, kaynak) => cagir('kermes_say', { p_code: kod, p_stand_id: standId, p_kaynak: kaynak })
export const kermesGeriAlSat = (kod, kaynak) => cagir('kermes_geri_al_sat', { p_code: kod, p_kaynak: kaynak })
export const kermesGeriAlSay = (kod, kaynak) => cagir('kermes_geri_al_say', { p_code: kod, p_kaynak: kaynak })
export const kermesRapor = () => cagir('kermes_rapor', {}, 20000)
export const kermesUret = (p5, p10, p20, p50, p100) => cagir('kermes_uret', { p5, p10, p20, p50, p100 }, 60000)
export const kermesSifirla = () => cagir('kermes_sifirla', {}, 60000)

// Kod listesi (yalnızca yönetici): 1000'erlik sayfalar hâlinde tamamını çeker.
export async function kodlariGetir({ deger = null, durum = null }, ilerleme = () => {}) {
  const hepsi = []
  let sonra = null
  for (;;) {
    const c = await cagir('kermes_kodlari_getir', { p_deger: deger, p_durum: durum, p_limit: 1000, p_sonra: sonra }, 30000)
    if (!c.ok) return c
    hepsi.push(...c.data)
    ilerleme(hepsi.length)
    if (c.data.length < 1000) break
    sonra = c.data[c.data.length - 1].code
  }
  return { ok: true, data: hepsi }
}

// Stand yönetimi (RLS: okuma yönetici+öğretmen; ekleme/güncelleme yalnızca yönetici)
function standHatasi(error) {
  if (error.code === '23505') return 'Bu adda bir stand zaten var.'
  if (error.code === '23514') return 'Stand adı boş olamaz.'
  return hataMetni(error)
}

export async function standlariGetir() {
  const { data, error } = await supabase.from('kermes_stands').select('id, name, active').order('name')
  return error ? { ok: false, mesaj: hataMetni(error) } : { ok: true, data }
}

export async function standEkle(ad) {
  const { error } = await supabase.from('kermes_stands').insert({ name: ad.trim(), active: true })
  return error ? { ok: false, mesaj: standHatasi(error) } : { ok: true }
}

export async function standGuncelle(id, alanlar) {
  const { error } = await supabase.from('kermes_stands').update(alanlar).eq('id', id)
  return error ? { ok: false, mesaj: standHatasi(error) } : { ok: true }
}
