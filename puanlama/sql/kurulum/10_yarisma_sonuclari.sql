-- =====================================================================================
-- YARISMA SONUCLARI (TOREN SAHNESI): TABLOLAR VE FONKSIYONLAR
-- =====================================================================================
-- Ne yapar:
--   Toren sirasinda iki sayfa kullanilir:  /reji (yonetici: isim girisi ve kontrol)  ve  /sahne (perde: yalnizca gosterim).
--   Sahne sayfasi giris yapmaz (anonim). Bu yuzden sahne HICBIR tabloyu okuyamaz; yalnizca wc_sahne_durum() fonksiyonunu
--   cagirabilir. Fonksiyon, sunucuda o anki adima gore YALNIZCA ekranda gorunmesi gerekeni dondurur:
--     bekleme ekrani : hic isim yok
--     baslik         : hic isim yok
--     3. / 2. / 1.   : yalnizca o kisi
--     kurusu         : uc kisi (hepsi zaten aciklanmis)
--   Acilmamis isimler sahneye hicbir yoldan gitmez.
--
-- Yeni nesneler (mevcut hicbir tabloya, fonksiyona, veriye dokunmaz):
--   wc_sonuc_isimler   9 satir: 3 yarisma x 3 derece (isim, okul). Satir guvenligi (RLS) acik, POLITIKA YOK.
--   wc_sonuc_ayar      tek satir: kurum yazisi, adim, surum sayaci, canli bayragi. RLS acik, POLITIKA YOK.
--   wc_sonuc_yonetici()                      aktif yonetici mi? (ic yardimci; kimse dogrudan cagirmasin diye yetki alinir)
--   wc_sonuc_oku()                           [yonetici] tum durum + isimler (reji)
--   wc_sonuc_isim_yaz(yarisma, derece, isim, okul)   [yonetici]
--   wc_sonuc_kurum_yaz(kurum)                [yonetici]
--   wc_sonuc_adim_git(adim)                  [yonetici] sahneyi bir adima goturur (-1 = bekleme, 0..14)
--   wc_sonuc_temizle()                       [yonetici] tum isimleri siler, sahneyi bekleme ekranina dondurur
--   wc_sahne_durum()                         [anon + giris yapmis herkes] sahnenin gorecegi, suzulmus durum
--
-- ADIMLAR (15): yarisma y (0, 1, 2) icin  y*5 + k :  k=0 baslik, 1 = 3. aciklaniyor, 2 = 2. aciklaniyor,
--   3 = 1. aciklaniyor, 4 = kursu (uc kisi birden).
--
-- CALISTIRMA: Supabase SQL Editor'de tek seferde. Tek islemdedir; hata olursa hicbir sey kurulmaz.
-- YENIDEN CALISTIRILAMAZ: nesneler zaten varsa hata verir (zararsiz). Onkosul: wc_staff tablosu (mevcut).
-- Kurulumdan sonra dogrulama/D8_yarisma_sonuclari_dogrulama.sql calistirilir.
-- =====================================================================================

begin;

-- ---------------------------------------------------------------------------------------------
-- 1) Tablolar
-- ---------------------------------------------------------------------------------------------
create table public.wc_sonuc_isimler (
  yarisma smallint not null check (yarisma between 1 and 3),
  derece  smallint not null check (derece between 1 and 3),
  isim    text not null default '' check (char_length(isim) <= 200),
  okul    text not null default '' check (char_length(okul) <= 200),
  primary key (yarisma, derece)
);

create table public.wc_sonuc_ayar (
  id         smallint primary key default 1 check (id = 1),
  kurum      text not null default 'Boyacı Mahmut Ziylan İmam Hatip Ortaokulu' check (char_length(kurum) <= 200),
  adim       smallint not null default -1 check (adim between -1 and 14),
  surum      bigint not null default 0,
  canli      boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.wc_sonuc_isimler (yarisma, derece)
select y, d from generate_series(1, 3) y, generate_series(1, 3) d;
insert into public.wc_sonuc_ayar (id) values (1);

-- Satir guvenligi acik, politika yok: kimse (yonetici dahil) tabloya dogrudan erisemez; yalnizca asagidaki
-- fonksiyonlar (security definer) okur ve yazar. Tablolarda anon ve authenticated icin hicbir yetki birakilmaz.
alter table public.wc_sonuc_isimler enable row level security;
alter table public.wc_sonuc_ayar enable row level security;
revoke all on public.wc_sonuc_isimler from public, anon, authenticated;
revoke all on public.wc_sonuc_ayar from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- 2) Yonetici denetimi (ic yardimci)
-- ---------------------------------------------------------------------------------------------
create function public.wc_sonuc_yonetici()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.wc_staff s
    where s.id = auth.uid() and s.is_active and s.role = 'admin'
  );
$$;

-- ---------------------------------------------------------------------------------------------
-- 3) Sahnenin gorecegi, suzulmus durum (anonim cagirabilir)
-- ---------------------------------------------------------------------------------------------
create function public.wc_sahne_durum()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_a public.wc_sonuc_ayar%rowtype;
  v_y smallint;
  v_k integer;
  v_sira integer;
  v_ekran jsonb;
begin
  select * into v_a from public.wc_sonuc_ayar where id = 1;
  if v_a.adim < 0 then
    v_ekran := jsonb_build_object('tur', 'bekle');
  else
    v_y := v_a.adim / 5 + 1;
    v_k := v_a.adim % 5;
    if v_k = 0 then
      v_ekran := jsonb_build_object('tur', 'baslik', 'yarisma', v_y);
    elsif v_k between 1 and 3 then
      v_sira := 4 - v_k; -- k=1 -> 3. ; k=2 -> 2. ; k=3 -> 1.
      select jsonb_build_object(
               'tur', 'kisi', 'yarisma', v_y, 'sira', v_sira,
               'kisi', jsonb_build_object('isim', i.isim, 'okul', i.okul))
        into v_ekran
        from public.wc_sonuc_isimler i
       where i.yarisma = v_y and i.derece = v_sira;
    else
      select jsonb_build_object(
               'tur', 'kursu', 'yarisma', v_y,
               'kisiler', jsonb_agg(jsonb_build_object('isim', i.isim, 'okul', i.okul) order by i.derece))
        into v_ekran
        from public.wc_sonuc_isimler i
       where i.yarisma = v_y;
    end if;
  end if;
  return jsonb_build_object(
    'surum', v_a.surum,
    'canli', v_a.canli,
    'kurum', v_a.kurum,
    'ekran', v_ekran
  );
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 4) Reji fonksiyonlari (yalnizca yonetici)
-- ---------------------------------------------------------------------------------------------
create function public.wc_sonuc_oku()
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
    'kurum', v_a.kurum,
    'adim', v_a.adim,
    'surum', v_a.surum,
    'canli', v_a.canli,
    'kisiler', (select jsonb_agg(jsonb_build_object('yarisma', i.yarisma, 'derece', i.derece, 'isim', i.isim, 'okul', i.okul)
                                 order by i.yarisma, i.derece)
                  from public.wc_sonuc_isimler i)
  );
end
$$;

create function public.wc_sonuc_isim_yaz(p_yarisma integer, p_derece integer, p_isim text, p_okul text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if p_yarisma is null or p_yarisma not between 1 and 3 or p_derece is null or p_derece not between 1 and 3 then
    raise exception 'Yarisma ve derece 1 ile 3 arasinda olmali.' using errcode = '22023';
  end if;
  if char_length(coalesce(p_isim, '')) > 200 or char_length(coalesce(p_okul, '')) > 200 then
    raise exception 'Isim ve okul en fazla 200 karakter olabilir.' using errcode = '22023';
  end if;
  update public.wc_sonuc_isimler
     set isim = btrim(coalesce(p_isim, '')), okul = btrim(coalesce(p_okul, ''))
   where yarisma = p_yarisma and derece = p_derece;
end
$$;

create function public.wc_sonuc_kurum_yaz(p_kurum text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.wc_sonuc_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if char_length(coalesce(p_kurum, '')) > 200 then
    raise exception 'Kurum yazisi en fazla 200 karakter olabilir.' using errcode = '22023';
  end if;
  update public.wc_sonuc_ayar set kurum = btrim(coalesce(p_kurum, '')) where id = 1;
end
$$;

-- Sahneyi bir adima goturur. canli: ileri gidilirken 1. aciklaniyor adimina gelindiyse true (davul + "Ve birinci...").
create function public.wc_sonuc_adim_git(p_adim integer)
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
  if p_adim is null or p_adim not between -1 and 14 then
    raise exception 'Adim -1 ile 14 arasinda olmali.' using errcode = '22023';
  end if;
  select adim into v_eski from public.wc_sonuc_ayar where id = 1 for update;
  v_canli := p_adim > v_eski and p_adim >= 0 and p_adim % 5 = 3;
  update public.wc_sonuc_ayar
     set adim = p_adim, canli = v_canli, surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

create function public.wc_sonuc_temizle()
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
     set adim = -1, canli = false, surum = surum + 1, updated_at = now()
   where id = 1
  returning * into v_a;
  return jsonb_build_object('adim', v_a.adim, 'surum', v_a.surum, 'canli', v_a.canli);
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 5) Yetkiler: anon yalnizca wc_sahne_durum() calistirabilir
-- ---------------------------------------------------------------------------------------------
revoke execute on function public.wc_sonuc_yonetici() from public, anon, authenticated;
revoke execute on function public.wc_sonuc_oku() from public, anon;
revoke execute on function public.wc_sonuc_isim_yaz(integer, integer, text, text) from public, anon;
revoke execute on function public.wc_sonuc_kurum_yaz(text) from public, anon;
revoke execute on function public.wc_sonuc_adim_git(integer) from public, anon;
revoke execute on function public.wc_sonuc_temizle() from public, anon;
revoke execute on function public.wc_sahne_durum() from public;

grant execute on function public.wc_sonuc_oku() to authenticated;
grant execute on function public.wc_sonuc_isim_yaz(integer, integer, text, text) to authenticated;
grant execute on function public.wc_sonuc_kurum_yaz(text) to authenticated;
grant execute on function public.wc_sonuc_adim_git(integer) to authenticated;
grant execute on function public.wc_sonuc_temizle() to authenticated;
grant execute on function public.wc_sahne_durum() to anon, authenticated;

commit;

-- =====================================================================================
-- GERI ALMA (yorum; yalnizca kurulum hemen geri alinacaksa). UYARI: tablolar silinince girilen isimler de silinir.
-- drop function public.wc_sahne_durum();
-- drop function public.wc_sonuc_temizle();
-- drop function public.wc_sonuc_adim_git(integer);
-- drop function public.wc_sonuc_kurum_yaz(text);
-- drop function public.wc_sonuc_isim_yaz(integer, integer, text, text);
-- drop function public.wc_sonuc_oku();
-- drop function public.wc_sonuc_yonetici();
-- drop table public.wc_sonuc_ayar;
-- drop table public.wc_sonuc_isimler;
-- =====================================================================================
