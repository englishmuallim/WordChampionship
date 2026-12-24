-- =====================================================================================
-- YARISMA SONUCLARI: TEK YARISMALIK AKIS (10_yarisma_sonuclari.sql'in uzerine)
-- =====================================================================================
-- Neden: Yarismalarin sonuclari farkli saatlerde, ayri ayri aciklanacak. Reji tek yarismalik olur:
--   bekleme (-1) -> baslik (0) -> 3. (1) -> 2. (2) -> 1. (3, davul) -> kursu (4).
--   Yarisma adi artik kodda sabit degil; rejiden yazilir ve "Yeni yarisma" ile temizlenir.
--   Sahne uc metin gosterir: "vurgulu baslik" (varsayilan Genc Sada), "yarisma adi", "alt satir"
--   (varsayilan Gaziantep Il Finali). Bunlar gizli degildir; acilmamis ISIMLER yine sahneye hic gitmez.
--
-- 10 numarali dosyaya DOKUNMAZ; onun kurdugu nesnelerin uzerine ekler/degistirir. 10'dan SONRA calistirilir.
--
-- Ne yapar:
--   1) wc_sonuc_ayar tablosuna 4 sutun ekler: vurgulu_baslik, yarisma_adi, alt_satir ve koordinator_okul
--      (eski "kurum" sutunu kalir, kullanilmaz). koordinator_okul: bos (secilmedi) ya da 1..3. Okulun ADI ve LOGOSU
--      uygulama kodundadir (src/lib/sonuclar.js, OKULLAR); veritabani yalnizca sira numarasini saklar.
--   2) Sahneyi bekleme ekranina alir (adim -1, surum + 1). Mevcut isimleri SILMEZ.
--   3) Eski fonksiyonlari kaldirir: wc_sonuc_isim_yaz(4 parametreli), wc_sonuc_kurum_yaz, wc_sonuc_temizle.
--   4) Yenilerini kurar: wc_sonuc_isim_yaz(derece, isim, okul), wc_sonuc_basliklar_yaz(vurgulu, yarisma_adi, alt_satir, koordinator_okul),
--      wc_sonuc_yeni_yarisma() [yarisma adi, koordinator okul secimi ve TUM isimleri temizler; vurgulu baslik ve alt satir kalir; sahne bekleme].
--   5) wc_sonuc_oku, wc_sonuc_adim_git (gecerli adim -1..4) ve wc_sahne_durum fonksiyonlarini yeniler
--      (ayni imza; mevcut yetkiler korunur: anon yalnizca wc_sahne_durum calistirabilir).
--   Kullanilan isim satirlari yalnizca yarisma = 1 olanlardir. 2 ve 3 numarali satirlar artik hic okunmaz
--   ("Yeni yarisma" onlari da temizler). Hicbir satir silinmez.
--
-- CALISTIRMA: Supabase SQL Editor'de tek seferde. Tek islemdedir; hata olursa hicbir sey degismez.
-- YENIDEN CALISTIRILAMAZ (sutunlar zaten var olur ve hata verir; zararsizdir).
-- Kurulumdan sonra dogrulama/D8_yarisma_sonuclari_dogrulama.sql calistirilir (10 ve 11'e gore guncel).
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------------------
-- 1) Yeni sutunlar
-- ---------------------------------------------------------------------------------------------
alter table public.wc_sonuc_ayar
  add column vurgulu_baslik text not null default 'Genç Sada' check (char_length(vurgulu_baslik) <= 200),
  add column yarisma_adi    text not null default ''          check (char_length(yarisma_adi) <= 200),
  add column alt_satir      text not null default 'Gaziantep İl Finali' check (char_length(alt_satir) <= 200),
  add column koordinator_okul smallint check (koordinator_okul between 1 and 3);

-- Sahne bekleme ekranina alinir (eski 15 adimli akistan kalan bir adim numarasi gecerli olmaz).
update public.wc_sonuc_ayar
   set adim = -1, canli = false, surum = surum + 1, updated_at = now()
 where id = 1;

-- ---------------------------------------------------------------------------------------------
-- 2) Eski fonksiyonlari kaldir
-- ---------------------------------------------------------------------------------------------
drop function public.wc_sonuc_isim_yaz(integer, integer, text, text);
drop function public.wc_sonuc_kurum_yaz(text);
drop function public.wc_sonuc_temizle();

-- ---------------------------------------------------------------------------------------------
-- 3) Sahnenin gorecegi, suzulmus durum (anonim cagirabilir). Imza ayni, yetkiler korunur.
-- ---------------------------------------------------------------------------------------------
create or replace function public.wc_sahne_durum()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.wc_sonuc_ayar%rowtype;
  v_sira integer;
  v_ekran jsonb;
begin
  select * into v_a from public.wc_sonuc_ayar where id = 1;
  if v_a.adim < 0 or v_a.adim > 4 then
    v_ekran := jsonb_build_object('tur', 'bekle');
  elsif v_a.adim = 0 then
    v_ekran := jsonb_build_object('tur', 'baslik');
  elsif v_a.adim between 1 and 3 then
    v_sira := 4 - v_a.adim; -- adim 1 -> 3. ; adim 2 -> 2. ; adim 3 -> 1.
    select jsonb_build_object(
             'tur', 'kisi', 'sira', v_sira,
             'kisi', jsonb_build_object('isim', i.isim, 'okul', i.okul))
      into v_ekran
      from public.wc_sonuc_isimler i
     where i.yarisma = 1 and i.derece = v_sira;
  else
    select jsonb_build_object(
             'tur', 'kursu',
             'kisiler', jsonb_agg(jsonb_build_object('isim', i.isim, 'okul', i.okul) order by i.derece))
      into v_ekran
      from public.wc_sonuc_isimler i
     where i.yarisma = 1;
  end if;
  return jsonb_build_object(
    'surum', v_a.surum,
    'canli', v_a.canli,
    'vurgulu', v_a.vurgulu_baslik,
    'yarisma_adi', v_a.yarisma_adi,
    'alt_satir', v_a.alt_satir,
    'okul', v_a.koordinator_okul,
    'ekran', v_ekran
  );
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 4) Reji fonksiyonlari (yalnizca yonetici)
-- ---------------------------------------------------------------------------------------------
create or replace function public.wc_sonuc_oku()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.wc_sonuc_ayar%rowtype;
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  select * into v_a from public.wc_sonuc_ayar where id = 1;
  return jsonb_build_object(
    'vurgulu', v_a.vurgulu_baslik,
    'yarisma_adi', v_a.yarisma_adi,
    'alt_satir', v_a.alt_satir,
    'okul', v_a.koordinator_okul,
    'adim', v_a.adim,
    'surum', v_a.surum,
    'canli', v_a.canli,
    'kisiler', (select jsonb_agg(jsonb_build_object('derece', i.derece, 'isim', i.isim, 'okul', i.okul) order by i.derece)
                  from public.wc_sonuc_isimler i where i.yarisma = 1)
  );
end
$$;

create function public.wc_sonuc_isim_yaz(p_derece integer, p_isim text, p_okul text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if p_derece is null or p_derece not between 1 and 3 then
    raise exception 'Derece 1 ile 3 arasinda olmali.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_isim, '')) > 200 or char_length(coalesce(p_okul, '')) > 200 then
    raise exception 'Isim ve okul en fazla 200 karakter olabilir.' using errcode = '22023';
  end if;
  update public.wc_sonuc_isimler
     set isim = btrim(coalesce(p_isim, '')), okul = btrim(coalesce(p_okul, ''))
   where yarisma = 1 and derece = p_derece;
end
$$;

create function public.wc_sonuc_basliklar_yaz(p_vurgulu text, p_yarisma_adi text, p_alt_satir text, p_okul integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_vurgulu, '')) > 200 or char_length(coalesce(p_yarisma_adi, '')) > 200
     or char_length(coalesce(p_alt_satir, '')) > 200 then
    raise exception 'Basliklar en fazla 200 karakter olabilir.' using errcode = '22023';
  end if;
  if p_okul is not null and p_okul not between 1 and 3 then
    raise exception 'Koordinator okul bos ya da 1 ile 3 arasinda olmali.' using errcode = '22023';
  end if;
  update public.wc_sonuc_ayar
     set vurgulu_baslik = btrim(coalesce(p_vurgulu, '')),
         yarisma_adi = btrim(coalesce(p_yarisma_adi, '')),
         alt_satir = btrim(coalesce(p_alt_satir, '')),
         koordinator_okul = p_okul
   where id = 1;
end
$$;

-- Sahneyi bir adima goturur: -1 bekleme, 0 baslik, 1 = 3., 2 = 2., 3 = 1. (canli: davul), 4 = kursu.
create or replace function public.wc_sonuc_adim_git(p_adim integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eski smallint;
  v_canli boolean;
  v_a public.wc_sonuc_ayar%rowtype;
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if p_adim is null or p_adim not between -1 and 4 then
    raise exception 'Adim -1 ile 4 arasinda olmali.' using errcode = '22023';
  end if;
  select adim into v_eski from public.wc_sonuc_ayar where id = 1 for update;
  v_canli := p_adim = 3 and p_adim > v_eski; -- yalnizca ileri gidilirken 1. aciklanir
  update public.wc_sonuc_ayar
     set adim = p_adim, canli = v_canli, surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

-- Yeni yarisma: yarisma adini, koordinator okul secimini ve butun isimleri siler, sahneyi bekleme ekranina dondurur.
-- Vurgulu baslik ve alt satir kalir.
create function public.wc_sonuc_yeni_yarisma()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.wc_sonuc_ayar%rowtype;
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  update public.wc_sonuc_isimler set isim = '', okul = '' where true;
  update public.wc_sonuc_ayar
     set yarisma_adi = '', koordinator_okul = null, adim = -1, canli = false, surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 5) Yetkiler (yeni fonksiyonlar icin). Yenilenen 3 fonksiyonun yetkileri korunur; anon yalnizca wc_sahne_durum.
-- ---------------------------------------------------------------------------------------------
revoke execute on function public.wc_sonuc_isim_yaz(integer, text, text) from public, anon;
revoke execute on function public.wc_sonuc_basliklar_yaz(text, text, text, integer) from public, anon;
revoke execute on function public.wc_sonuc_yeni_yarisma() from public, anon;
grant execute on function public.wc_sonuc_isim_yaz(integer, text, text) to authenticated;
grant execute on function public.wc_sonuc_basliklar_yaz(text, text, text, integer) to authenticated;
grant execute on function public.wc_sonuc_yeni_yarisma() to authenticated;

-- Emniyet: yenilenen fonksiyonlarin yetkileri 10'daki gibi kalmali (yeniden belirtilir; zararsizdir).
revoke execute on function public.wc_sonuc_oku() from public, anon;
revoke execute on function public.wc_sonuc_adim_git(integer) from public, anon;
revoke execute on function public.wc_sahne_durum() from public;
grant execute on function public.wc_sonuc_oku() to authenticated;
grant execute on function public.wc_sonuc_adim_git(integer) to authenticated;
grant execute on function public.wc_sahne_durum() to anon, authenticated;

commit;

-- =====================================================================================
-- GERI ALMA: dosyada yok. 10'daki eski fonksiyon govdeleri 10_yarisma_sonuclari.sql icindedir; geri almak icin
-- yeni 3 fonksiyonu silip 10'daki ilgili fonksiyonlari yeniden olusturmak gerekir. Gerek olmamasi beklenir.
-- =====================================================================================
