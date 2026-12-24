-- =====================================================================================
-- YARISMA SONUCLARI: YARISMACI LISTESI VE "OKUYAN YARISMACI" EKRANI (10 ve 11'in uzerine)
-- =====================================================================================
-- Neden: Toren sirasinda her yarismaci okurken sahnede yalnizca onun adi gorunecek ("Okuyan: Hafiz Ali ORNEK").
--   Yarismaci listesi rejide hazirlanir; sahneye yalnizca o an okuyanin ADI gider.
--
-- CANLIYA ZARAR VERMEZ: Bu dosyadaki degisiklikler yalnizca EKLEMELIDIR. Su an yayindaki sahne/reji surumunun cagirdigi
--   fonksiyonlarin adlari, parametreleri ve dondurdugu alanlar degismez; yalnizca yeni alanlar eklenir.
--   Sahne durumunda "okuma" ekrani sadece reji bir yarismaciyi sahneye getirirse olusur; eski sahne surumu bilmedigi
--   bu ekran turunu bekleme ekrani olarak gosterir (hata vermez).
--
-- Ne yapar:
--   1) wc_sonuc_yarismacilar tablosunu kurar (RLS acik, hicbir rolun dogrudan yetkisi yok; 10'daki duzenle ayni).
--   2) wc_sonuc_ayar tablosuna 3 sutun ekler: hafiz_unvani (Hafiz unvani eklensin mi), okuyan_isim, okuyan_okul
--      (sahnedeki yarismaci; bos = yok).
--   3) Yeni reji fonksiyonlari (yalnizca yonetici): wc_sonuc_liste_oku, wc_sonuc_liste_yaz, wc_sonuc_yarismaci_getir,
--      wc_sonuc_hafiz_yaz.
--   4) Yenilenen fonksiyonlar (ayni imza, yetkiler korunur): wc_sahne_durum (okuma ekrani), wc_sonuc_oku (okuyan ve
--      hafiz alanlari eklenir), wc_sonuc_adim_git (adim degisince okuyan temizlenir), wc_sonuc_yeni_yarisma
--      (liste, okuyan ve hafiz unvani da temizlenir).
--
-- SAHNEYE NE GIDER (okuma ekrani): yalnizca  { tur: "okuma", ad: "Hafiz Ali ORNEK" }  ve her ekranda giden ortak metinler
--   (vurgulu baslik, yarisma adi, alt satir). Okul adi, listenin tamami, diger isimler ve koordinator okul GITMEZ.
--
-- CALISTIRMA: 10 ve 11'den SONRA, Supabase SQL Editor'de tek seferde. Tek islemdedir; hata olursa hicbir sey degismez.
-- Yeniden calistirilabilir (zararsiz). Sonra dogrulama/D8_yarisma_sonuclari_dogrulama.sql calistirilir.
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------------------
-- 1) Tablo ve sutunlar
-- ---------------------------------------------------------------------------------------------
create table if not exists public.wc_sonuc_yarismacilar (
  id    bigint generated always as identity primary key,
  konum integer not null,                                  -- listede yazilis sirasi (numarasizlar bu siraya gore dizilir)
  sira  integer check (sira between 1 and 9999),           -- istege bagli yarismaci numarasi
  isim  text not null check (char_length(btrim(isim)) between 1 and 200),
  okul  text not null default '' check (char_length(okul) <= 200)
);

alter table public.wc_sonuc_yarismacilar enable row level security;
revoke all on public.wc_sonuc_yarismacilar from public, anon, authenticated;

alter table public.wc_sonuc_ayar
  add column if not exists hafiz_unvani boolean not null default false,
  add column if not exists okuyan_isim  text check (char_length(okuyan_isim) <= 200),
  add column if not exists okuyan_okul  text check (char_length(okuyan_okul) <= 200);

-- ---------------------------------------------------------------------------------------------
-- 2) Sahnenin gorecegi durum (anonim cagirabilir). Ayni imza; yalnizca "okuma" ekrani eklenir.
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
  v_okul smallint;
begin
  select * into v_a from public.wc_sonuc_ayar where id = 1;
  v_okul := v_a.koordinator_okul;
  if v_a.adim = -1 and v_a.okuyan_isim is not null then
    -- Okuyan yarismaci: yalniz ad (unvan aciksa basa "Hafiz" eklenir; zaten varsa tekrar eklenmez). Okul ve koordinator okul gitmez.
    v_ekran := jsonb_build_object(
      'tur', 'okuma',
      'ad', case
              when v_a.hafiz_unvani
                   and lower(v_a.okuyan_isim) not like 'hafız %' and lower(v_a.okuyan_isim) not like 'hafiz %'
                then 'Hafız ' || v_a.okuyan_isim
              else v_a.okuyan_isim
            end);
    v_okul := null;
  elsif v_a.adim < 0 or v_a.adim > 4 then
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
    'okul', v_okul,
    'ekran', v_ekran
  );
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 3) Reji okuma fonksiyonu: eski alanlar aynen, yenileri eklenir (okuyan, hafiz)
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
                  from public.wc_sonuc_isimler i where i.yarisma = 1),
    'hafiz', v_a.hafiz_unvani,
    'okuyan', case when v_a.okuyan_isim is null then null
                   else jsonb_build_object('isim', v_a.okuyan_isim, 'okul', coalesce(v_a.okuyan_okul, '')) end
  );
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 4) Yarismaci listesi (yalnizca yonetici)
-- ---------------------------------------------------------------------------------------------
-- Liste: numaraya gore; numarasizlar altta, yazildigi sirayla.
create or replace function public.wc_sonuc_liste_oku()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  return coalesce(
    (select jsonb_agg(jsonb_build_object('id', y.id, 'sira', y.sira, 'isim', y.isim, 'okul', y.okul)
                      order by y.sira asc nulls last, y.konum asc)
       from public.wc_sonuc_yarismacilar y),
    '[]'::jsonb);
end
$$;

-- Listeyi toptan degistirir. p_liste: [{ "sira": 3 veya null, "isim": "...", "okul": "..." }, ...] (yazilis sirasiyla).
-- Sahnedeki yarismaci (okuyan) listeden bagimsizdir: liste degisince sahne degismez.
create or replace function public.wc_sonuc_liste_yaz(p_liste jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  e jsonb;
  n integer := 0;
  v_sira numeric;
  v_isim text;
  v_okul text;
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if p_liste is null or jsonb_typeof(p_liste) <> 'array' then
    raise exception 'Liste bir dizi olmali.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_liste) > 1000 then
    raise exception 'Listede en fazla 1000 yarismaci olabilir.' using errcode = '22023';
  end if;
  -- Fonksiyon tek islemdir: herhangi bir satir gecersizse eski liste aynen kalir.
  delete from public.wc_sonuc_yarismacilar where true;
  for e in select value from jsonb_array_elements(p_liste) loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'isim') is distinct from 'string' then
      raise exception 'Her satirda isim (metin) olmali.' using errcode = '22023';
    end if;
    v_isim := btrim(e ->> 'isim');
    v_okul := btrim(coalesce(e ->> 'okul', ''));
    if char_length(v_isim) = 0 or char_length(v_isim) > 200 or char_length(v_okul) > 200 then
      raise exception 'Isim 1-200, okul en fazla 200 karakter olmali.' using errcode = '22023';
    end if;
    v_sira := null;
    if jsonb_typeof(e -> 'sira') is not null and jsonb_typeof(e -> 'sira') <> 'null' then
      if jsonb_typeof(e -> 'sira') <> 'number' then
        raise exception 'Sira numarasi sayi olmali.' using errcode = '22023';
      end if;
      v_sira := (e ->> 'sira')::numeric;
      if v_sira <> trunc(v_sira) or v_sira not between 1 and 9999 then
        raise exception 'Sira numarasi 1 ile 9999 arasinda tam sayi olmali.' using errcode = '22023';
      end if;
    end if;
    n := n + 1;
    insert into public.wc_sonuc_yarismacilar (konum, sira, isim, okul) values (n, v_sira::integer, v_isim, v_okul);
  end loop;
  return jsonb_build_object('adet', n);
end
$$;

-- Bir yarismaciyi sahneye getirir (okuma ekrani). Sonuc adimlarindaysa sahne bekleme adimina alinir.
create or replace function public.wc_sonuc_yarismaci_getir(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_y public.wc_sonuc_yarismacilar%rowtype;
  v_a public.wc_sonuc_ayar%rowtype;
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  select * into v_y from public.wc_sonuc_yarismacilar where id = p_id;
  if not found then
    raise exception 'Yarismaci listede bulunamadi (liste kaydedilmemis olabilir).' using errcode = '22023';
  end if;
  update public.wc_sonuc_ayar
     set okuyan_isim = v_y.isim, okuyan_okul = v_y.okul,
         adim = -1, canli = false, surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

-- "Hafiz unvani ekle" secimi. Ekranda okuyan varsa surum artar (yumusak gecisle yeni ad gorunur); aksi halde artmaz
-- (sonuc adimlarindaki canli/davul durumunu etkilememek icin).
create or replace function public.wc_sonuc_hafiz_yaz(p_hafiz boolean)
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
  if p_hafiz is null then
    raise exception 'Hafiz unvani secimi bos olamaz.' using errcode = '22023';
  end if;
  update public.wc_sonuc_ayar
     set hafiz_unvani = p_hafiz,
         surum = surum + case when adim = -1 and okuyan_isim is not null and hafiz_unvani <> p_hafiz then 1 else 0 end,
         updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('hafiz', v_a.hafiz_unvani, 'surum', v_a.surum);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 5) Yenilenen fonksiyonlar (ayni imza)
-- ---------------------------------------------------------------------------------------------
-- Adim degisince (bekleme dahil) sahnedeki yarismaci temizlenir: sonuc adimlarina gecince okuma ekranindan cikilir,
-- "Bekleme ekranina don" okuma ekranini kapatir.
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
     set adim = p_adim, canli = v_canli, okuyan_isim = null, okuyan_okul = null,
         surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

-- Yeni yarisma: ayrica yarismaci listesini, sahnedeki yarismaciyi ve Hafiz unvani secimini temizler.
create or replace function public.wc_sonuc_yeni_yarisma()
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
  delete from public.wc_sonuc_yarismacilar where true;
  update public.wc_sonuc_ayar
     set yarisma_adi = '', koordinator_okul = null, hafiz_unvani = false, okuyan_isim = null, okuyan_okul = null,
         adim = -1, canli = false, surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 6) Yetkiler: anon yalnizca wc_sahne_durum; yeni fonksiyonlar yalnizca oturum acmis (ve icinde yonetici denetimli) kullanicilar
-- ---------------------------------------------------------------------------------------------
revoke execute on function public.wc_sonuc_liste_oku() from public, anon;
revoke execute on function public.wc_sonuc_liste_yaz(jsonb) from public, anon;
revoke execute on function public.wc_sonuc_yarismaci_getir(bigint) from public, anon;
revoke execute on function public.wc_sonuc_hafiz_yaz(boolean) from public, anon;
grant execute on function public.wc_sonuc_liste_oku() to authenticated;
grant execute on function public.wc_sonuc_liste_yaz(jsonb) to authenticated;
grant execute on function public.wc_sonuc_yarismaci_getir(bigint) to authenticated;
grant execute on function public.wc_sonuc_hafiz_yaz(boolean) to authenticated;

-- Yenilenen fonksiyonlarin yetkileri korunur (yeniden belirtilir; zararsizdir).
revoke execute on function public.wc_sonuc_oku() from public, anon;
revoke execute on function public.wc_sonuc_adim_git(integer) from public, anon;
revoke execute on function public.wc_sonuc_yeni_yarisma() from public, anon;
revoke execute on function public.wc_sahne_durum() from public;
grant execute on function public.wc_sonuc_oku() to authenticated;
grant execute on function public.wc_sonuc_adim_git(integer) to authenticated;
grant execute on function public.wc_sonuc_yeni_yarisma() to authenticated;
grant execute on function public.wc_sahne_durum() to anon, authenticated;

commit;

-- =====================================================================================
-- GERI ALMA: dosyada yok. Yeni fonksiyonlar/tablo/sutunlar yayindaki surumu etkilemez; istenirse silinebilir.
-- 11'deki wc_sahne_durum, wc_sonuc_oku, wc_sonuc_adim_git ve wc_sonuc_yeni_yarisma govdeleri 11_tek_yarisma.sql icindedir.
-- =====================================================================================
