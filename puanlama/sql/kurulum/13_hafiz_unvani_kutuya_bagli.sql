-- =====================================================================================
-- "HAFIZ" UNVANINI YALNIZCA KUTU BELIRLESIN (sahne ekranlari)
-- =====================================================================================
-- NEDEN: Sahne, ismin basindaki "Hafiz" sozcugunu isimden okuyup unvan olarak gosteriyordu. Veritabani ise unvani yalniz OKUMA
-- ekraninda kutuya (wc_sonuc_ayar.hafiz_unvani) gore ekliyordu; 3./2./1. ve kursu ekranlarinda kayitli isimleri oldugu gibi
-- gonderiyordu. Bu yuzden kutu isaretli degilken de, ada elle yazilmis ya da onceden eklenip kaydedilmis "Hafiz" gorunuyordu.
--
-- DUZELTME: Kutu tek kaynak olur. wc_sahne_durum sahneye giden TUM adlari (okuma, 3., 2., 1., kursu) kutuya gore duzenler:
--   kutu kapali -> adin basindaki "Hafiz" (buyuk/kucuk, i/ı fark etmez) atilir;
--   kutu acik   -> adin basinda tek "Hafiz" olur (zaten varsa tekrar eklenmez).
-- Kayitli isimler DEGISMEZ; yalnizca sahneye giden metin duzenlenir. Kutuyu sonradan degistirmek sahneyi hemen uydurur.
--
-- CALISTIRMA SIRASI: 10, 11, 12'den SONRA. Yalnizca ekleme/yenileme yapar (create or replace; ayni imza, yetkiler korunur);
-- yeniden calistirilabilir. Calistirilmazsa eski davranis surer (sahne bozulmaz).
-- =====================================================================================

begin;

-- Yardimci: adi unvan durumuna gore duzenler. Yalnizca wc_sahne_durum icinden kullanilir; anon ve diger kullanicilara acik DEGIL.
create or replace function public.wc_ad_unvan(p_ad text, p_hafiz boolean)
returns text
language sql
immutable
set search_path = ''
as $f$
  select case
           when p_ad is null or btrim(p_ad) = '' then p_ad
           when coalesce(p_hafiz, false) then
             'Hafız ' || regexp_replace(btrim(p_ad), '^[Hh][Aa][Ff][ıIiİ][Zz]\s+(?=\S)', '')
           else regexp_replace(btrim(p_ad), '^[Hh][Aa][Ff][ıIiİ][Zz]\s+(?=\S)', '')
         end
$f$;
revoke execute on function public.wc_ad_unvan(text, boolean) from public;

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
  v_okul smallint;
begin
  select * into v_a from public.wc_sonuc_ayar where id = 1;
  v_okul := v_a.koordinator_okul;
  if v_a.adim = -1 and v_a.okuyan_isim is not null then
    -- Okuyan yarismaci: yalniz ad (unvan aciksa basa "Hafiz" eklenir; zaten varsa tekrar eklenmez). Okul ve koordinator okul gitmez.
    v_ekran := jsonb_build_object(
      'tur', 'okuma',
      'ad', public.wc_ad_unvan(v_a.okuyan_isim, v_a.hafiz_unvani));
    v_okul := null;
  elsif v_a.adim < 0 or v_a.adim > 4 then
    v_ekran := jsonb_build_object('tur', 'bekle');
  elsif v_a.adim = 0 then
    v_ekran := jsonb_build_object('tur', 'baslik');
  elsif v_a.adim between 1 and 3 then
    v_sira := 4 - v_a.adim; -- adim 1 -> 3. ; adim 2 -> 2. ; adim 3 -> 1.
    select jsonb_build_object(
             'tur', 'kisi', 'sira', v_sira,
             'kisi', jsonb_build_object('isim', public.wc_ad_unvan(i.isim, v_a.hafiz_unvani), 'okul', i.okul))
      into v_ekran
      from public.wc_sonuc_isimler i
     where i.yarisma = 1 and i.derece = v_sira;
  else
    select jsonb_build_object(
             'tur', 'kursu',
             'kisiler', jsonb_agg(jsonb_build_object('isim', public.wc_ad_unvan(i.isim, v_a.hafiz_unvani), 'okul', i.okul) order by i.derece))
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
    'okul', v_okul,
    'ekran', v_ekran
  );
end
$$;
revoke execute on function public.wc_sahne_durum() from public;
grant execute on function public.wc_sahne_durum() to anon, authenticated;

commit;

-- =====================================================================================
-- GERI ALMA: istenirse 12_yarismaci_listesi.sql icindeki wc_sahne_durum govdesi yeniden calistirilir
-- (create or replace) ve  drop function public.wc_ad_unvan(text, boolean);  yazilir.
-- =====================================================================================
