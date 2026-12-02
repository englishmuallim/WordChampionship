-- =====================================================================================
-- KERMES FIS SISTEMI: YENI TABLOLAR VE FONKSIYONLAR (kermes_ onekli)
-- =====================================================================================
-- BU DOSYA KALICI DEGISIKLIK YAPAR (3 tablo, fonksiyonlar, politikalar ekler).
-- Mevcut hicbir tabloya, fonksiyona ya da veriye dokunmaz; yalnizca public.wc_staff tablosunu OKUR.
-- Tek islemdedir (begin ... commit): bir hata olursa hicbir sey kurulmaz. YENIDEN CALISTIRILAMAZ
-- (nesneler zaten varsa hata verir; zararsizdir). Once bu dosyayi oku, sonra Supabase SQL Editor'de calistir.
-- Calistirdiktan sonra D6_kermes_dogrulama.sql dosyasini calistir (kendini geri alan rapor).
--
-- NE KURULUR
--   kermes_stands   : stand listesi (ad, aktif). Yonetici ekler/duzenler, yonetici ve ogretmen okur. Silinmez.
--   kermes_tokens   : her fis bir satir. code = 8 hane: 7 rastgele hane + 1 Luhn kontrol basamagi (basili numara ve
--                     barkod). denomination 5/10/20. status: printed -> sold -> redeemed. Satis ve sayim alanlari.
--   kermes_scan_log : her okutmanin denetim kaydi (okutma basarili de olsa hatali da olsa). source: okuyucu | kamera | elle.
--
-- FONKSIYONLAR (hepsi security definer, search_path sabit)
--   kermes_yetkili()                          aktif yonetici/ogretmen mi? (yalnizca bu iki rol)
--   kermes_yonetici()                         aktif yonetici mi?
--   kermes_uret(p5, p10, p20)                 [yonetici] fis uretir (her cagri EK fis uretir)
--   kermes_kodlari_getir(deger, durum, limit, sonra)   [yonetici] kod listesi (yazdirma icin, sayfa sayfa)
--   kermes_sat(kod, kaynak)                   kasa: printed -> sold
--   kermes_say(kod, stand_id, kaynak)         sayim: sold -> redeemed (printed ise SUPHELI, durum degismez)
--   kermes_geri_al_sat(kod, kaynak)           sold -> printed (ogretmen: kendi islemi ve 10 dk; yonetici: hepsi)
--   kermes_geri_al_say(kod, kaynak)           redeemed -> sold (ayni kurallar)
--   kermes_rapor()                            yonetici ve ogretmen: toplamlar, stand ozeti, supheli kayitlar, kaynak sayilari
--   kermes_sifirla()                          [yonetici] TUM fis ve okutma kayitlarini siler (standlara dokunmaz)
--   Ic yardimcilar (kimse cagiramaz): kermes_kod_uret, kermes_luhn_ekle, kermes_kaynak_kontrol, kermes_log,
--   kermes_stand_ozeti, kermes_geri_alma_suresi. kermes_luhn_gecerli(text) saf bir kontroldur (anon haric herkes).
--
-- ATOMIKLIK
--   Durum degisimi tek bir kosullu UPDATE ile yapilir:  UPDATE ... WHERE code = ? AND status = 'printed' RETURNING ...
--   Ayni fisi iki cihaz ayni anda okutursa satiri ilk kilitleyen kazanir; ikincisi kilidi bekler, kosulu yeniden
--   degerlendirir, satir artik 'sold' oldugu icin 0 satir gunceller ve "zaten_satildi" doner. Geri alma islemleri
--   satiri SELECT ... FOR UPDATE ile kilitleyip kontrol eder (ayni anda sayim/satis ile yaris yoktur).
--
-- SONUC KODLARI (jsonb 'sonuc' alani ve kermes_scan_log.result)
--   ok | bulunamadi | okuma_hatasi (kontrol basamagi tutmuyor) | gecersiz_format (8 hane degil) |
--   zaten_satildi | zaten_sayildi | supheli (sayimda satilmamis fis) |
--   geri_alinamaz (durum uygun degil) | yetkisiz_geri_alma (baskasinin islemi) | sure_doldu (10 dk gecti)
--   Yetki yoksa ya da parametre gecersizse (kaynak, stand, adet) fonksiyon HATA verir (bu durumda kayit yazilmaz).
--
-- GUVENLIK
--   * kermes_tokens ve kermes_scan_log: RLS acik, politika YOK, authenticated/anon/public'in HICBIR tablo yetkisi yok.
--     Yani kod listesine hicbir kullanici (yonetici dahil) tabloyu dogrudan sorgulayarak ulasamaz; yonetici yalnizca
--     kermes_kodlari_getir ile, ogretmen ise hicbir yolla kod listesi alamaz. Ogretmen yalnizca okutma fonksiyonlarini
--     ve kermes_rapor'u cagirabilir. (Rapordaki supheli okutma satirlari yalnizca OKUTULMUS kodlari icerir.)
--   * kermes_stands: RLS acik. authenticated: select (yonetici+ogretmen), insert/update (yalnizca yonetici; yalnizca ad
--     ve aktif sutunlari). Silme yetkisi yok.
--   * anon ve public'in hicbir nesne uzerinde yetkisi yok (fonksiyonlar dahil).
--
-- AYAR
--   Geri alma suresi: kermes_geri_alma_suresi() fonksiyonundaki '10 minutes' (yeniden tanimlayarak degistirilebilir).
-- =====================================================================================

begin;

-- -------------------------------------------------------------------------------------
-- 1) Saf yardimcilar: Luhn kontrol basamagi
-- -------------------------------------------------------------------------------------
-- Tum kod (kontrol basamagi dahil) Luhn'a uyuyor mu? Sagdan ikinci, dorduncu... hane ikiye katlanir.
create function public.kermes_luhn_gecerli(p_kod text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_toplam integer := 0;
  v_hane integer;
  v_uzun integer;
  i integer;
begin
  if p_kod is null or p_kod !~ '^[0-9]+$' then
    return false;
  end if;
  v_uzun := length(p_kod);
  for i in 1 .. v_uzun loop
    v_hane := substr(p_kod, v_uzun - i + 1, 1)::integer; -- i = 1 en sagdaki hane
    if i % 2 = 0 then
      v_hane := v_hane * 2;
      if v_hane > 9 then
        v_hane := v_hane - 9;
      end if;
    end if;
    v_toplam := v_toplam + v_hane;
  end loop;
  return v_toplam % 10 = 0;
end
$$;

-- Verilen rakamlarin sonuna Luhn kontrol basamagini ekler (ornek: 7 hane -> 8 hane).
create function public.kermes_luhn_ekle(p_govde text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_toplam integer := 0;
  v_hane integer;
  v_uzun integer;
  i integer;
begin
  if p_govde is null or p_govde !~ '^[0-9]+$' then
    raise exception 'Luhn govdesi yalnizca rakam icermeli.' using errcode = '22023';
  end if;
  v_uzun := length(p_govde);
  for i in 1 .. v_uzun loop
    v_hane := substr(p_govde, v_uzun - i + 1, 1)::integer; -- i = 1 en sagdaki hane (kontrol basamagi eklenince 2. olur)
    if i % 2 = 1 then
      v_hane := v_hane * 2;
      if v_hane > 9 then
        v_hane := v_hane - 9;
      end if;
    end if;
    v_toplam := v_toplam + v_hane;
  end loop;
  return p_govde || ((10 - v_toplam % 10) % 10)::text;
end
$$;

-- 7 rastgele hane + Luhn = 8 haneli kod. Rastgelelik gen_random_uuid() (kriptografik) kaynaklidir; sirali degildir.
create function public.kermes_kod_uret()
returns text
language sql
volatile
set search_path = ''
as $$
  select public.kermes_luhn_ekle(
    lpad(
      ((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint) % 10000000)::text,
      7, '0'
    )
  );
$$;

-- Okutma kaynaklari: yalnizca okuyucu, kamera, elle.
create function public.kermes_kaynak_kontrol(p_kaynak text)
returns void
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_kaynak is null or p_kaynak not in ('okuyucu', 'kamera', 'elle') then
    raise exception 'Gecersiz okutma kaynagi (okuyucu, kamera ya da elle olmali).' using errcode = '22023';
  end if;
end
$$;

-- Geri alma suresi (ogretmen icin).
create function public.kermes_geri_alma_suresi()
returns interval
language sql
immutable
set search_path = ''
as $$
  select interval '10 minutes';
$$;

-- -------------------------------------------------------------------------------------
-- 2) Tablolar
-- -------------------------------------------------------------------------------------
create table public.kermes_stands (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint kermes_stands_name_chk check (btrim(name) <> '')
);

-- Ayni ad (buyuk/kucuk harf ve bosluk farki gozetilmeden) iki kez eklenemesin
create unique index kermes_stands_name_uq on public.kermes_stands (lower(btrim(name)));

create table public.kermes_tokens (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  denomination smallint not null,
  status text not null default 'printed',
  sold_at timestamptz,
  sold_by uuid references public.wc_staff (id),
  redeemed_at timestamptz,
  redeemed_stand_id uuid references public.kermes_stands (id),
  redeemed_by uuid references public.wc_staff (id),
  created_at timestamptz not null default now(),
  constraint kermes_tokens_code_uq unique (code),
  constraint kermes_tokens_code_chk check (code ~ '^[0-9]{8}$' and public.kermes_luhn_gecerli(code)),
  constraint kermes_tokens_denomination_chk check (denomination in (5, 10, 20)),
  constraint kermes_tokens_status_chk check (status in ('printed', 'sold', 'redeemed')),
  -- Durum ile alanlar celisemez
  constraint kermes_tokens_durum_chk check (
    (status = 'printed'  and sold_at is null and sold_by is null
                         and redeemed_at is null and redeemed_stand_id is null and redeemed_by is null)
    or
    (status = 'sold'     and sold_at is not null and sold_by is not null
                         and redeemed_at is null and redeemed_stand_id is null and redeemed_by is null)
    or
    (status = 'redeemed' and sold_at is not null and sold_by is not null
                         and redeemed_at is not null and redeemed_stand_id is not null and redeemed_by is not null)
  )
);

create index kermes_tokens_status_idx on public.kermes_tokens (status);
create index kermes_tokens_stand_idx on public.kermes_tokens (redeemed_stand_id) where redeemed_stand_id is not null;
create index kermes_tokens_deger_kod_idx on public.kermes_tokens (denomination, code);

create table public.kermes_scan_log (
  id bigint generated always as identity primary key,
  code text not null,   -- yabanci anahtar YOK: bulunamayan/hatali kodlar da kaydedilir (en cok 32 karakter)
  action text not null,
  result text not null,
  source text not null,
  stand_id uuid references public.kermes_stands (id),
  user_id uuid references public.wc_staff (id),
  created_at timestamptz not null default now(),
  constraint kermes_scan_log_action_chk check (action in ('sell', 'redeem', 'undo_sell', 'undo_redeem')),
  constraint kermes_scan_log_source_chk check (source in ('okuyucu', 'kamera', 'elle')),
  constraint kermes_scan_log_result_chk check (result in (
    'ok', 'bulunamadi', 'okuma_hatasi', 'gecersiz_format', 'zaten_satildi', 'zaten_sayildi', 'supheli',
    'geri_alinamaz', 'yetkisiz_geri_alma', 'sure_doldu'
  ))
);

create index kermes_scan_log_created_idx on public.kermes_scan_log (created_at);
create index kermes_scan_log_code_idx on public.kermes_scan_log (code);
create index kermes_scan_log_supheli_idx on public.kermes_scan_log (created_at) where result = 'supheli';

-- -------------------------------------------------------------------------------------
-- 3) Yetki yardimcilari (RLS politikalari ve fonksiyonlar kullanir)
-- -------------------------------------------------------------------------------------
create function public.kermes_yetkili()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.wc_staff s
    where s.id = auth.uid() and s.is_active and s.role in ('admin', 'teacher')
  );
$$;

create function public.kermes_yonetici()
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

-- -------------------------------------------------------------------------------------
-- 4) Ic yardimcilar: kayit ve stand ozeti
-- -------------------------------------------------------------------------------------
create function public.kermes_log(p_kod text, p_action text, p_sonuc text, p_stand uuid, p_kaynak text)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.kermes_scan_log (code, action, result, source, stand_id, user_id)
  values (left(coalesce(p_kod, ''), 32), p_action, p_sonuc, p_kaynak, p_stand, auth.uid());
$$;

create function public.kermes_stand_ozeti(p_stand uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('adet', count(*), 'toplam', coalesce(sum(t.denomination), 0))
  from public.kermes_tokens t
  where t.redeemed_stand_id = p_stand;
$$;

-- -------------------------------------------------------------------------------------
-- 5) Yonetici: fis uretimi ve kod listesi
-- -------------------------------------------------------------------------------------
-- Her cagri EK fis uretir (var olanlari silmez). Her deger icin 0..5000, toplam en az 1.
create function public.kermes_uret(p5 integer, p10 integer, p20 integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_degerler integer[] := array[5, 10, 20];
  v_adetler integer[] := array[p5, p10, p20];
  v_i integer;
  v_hedef integer;
  v_eklenen integer;
  v_bu_tur integer;
  v_tur integer;
  v_sonuc jsonb := '{}'::jsonb;
begin
  if not public.kermes_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  if p5 is null or p10 is null or p20 is null
     or p5 < 0 or p10 < 0 or p20 < 0 or p5 > 5000 or p10 > 5000 or p20 > 5000
     or p5 + p10 + p20 < 1 then
    raise exception 'Adetler 0 ile 5000 arasinda olmali ve toplam en az 1 olmali.' using errcode = '22023';
  end if;

  for v_i in 1 .. 3 loop
    v_hedef := v_adetler[v_i];
    v_eklenen := 0;
    v_tur := 0;
    while v_eklenen < v_hedef loop
      v_tur := v_tur + 1;
      if v_tur > 50 then
        raise exception 'Benzersiz kod uretilemedi (cok fazla cakisma).';
      end if;
      -- generate_series her satir icin kermes_kod_uret()'i ayri calistirir; cakisanlar atlanir, eksik kalan sonraki turda tamamlanir
      insert into public.kermes_tokens (code, denomination)
      select public.kermes_kod_uret(), v_degerler[v_i]
      from generate_series(1, v_hedef - v_eklenen)
      on conflict (code) do nothing;
      get diagnostics v_bu_tur = row_count;
      v_eklenen := v_eklenen + v_bu_tur;
    end loop;
    v_sonuc := v_sonuc || jsonb_build_object(v_degerler[v_i]::text, v_eklenen);
  end loop;

  return jsonb_build_object('uretilen', v_sonuc, 'toplam', p5 + p10 + p20);
end
$$;

-- Kod listesi (yazdirma icin). Kod sirasina gore, p_sonra'dan sonrasi, en cok 1000 satir (sonraki sayfa icin
-- son kodu p_sonra olarak ver). p_deger / p_durum bos ise suzme yapilmaz.
create function public.kermes_kodlari_getir(
  p_deger smallint default null,
  p_durum text default null,
  p_limit integer default 1000,
  p_sonra text default null
)
returns table (code text, denomination smallint, status text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.kermes_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  return query
    select t.code, t.denomination, t.status
    from public.kermes_tokens t
    where (p_deger is null or t.denomination = p_deger)
      and (p_durum is null or t.status = p_durum)
      and (p_sonra is null or t.code > p_sonra)
    order by t.code
    limit greatest(1, least(coalesce(p_limit, 1000), 1000));
end
$$;

-- -------------------------------------------------------------------------------------
-- 6) Kasa: satis
-- -------------------------------------------------------------------------------------
create function public.kermes_sat(p_code text, p_kaynak text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_kod text := btrim(coalesce(p_code, ''));
  v_deger smallint;
  v_durum text;
  v_zaman timestamptz;
begin
  if not public.kermes_yetkili() then
    raise exception 'Kermes islemleri icin yetkiniz yok.' using errcode = '42501';
  end if;
  perform public.kermes_kaynak_kontrol(p_kaynak);

  if v_kod !~ '^[0-9]{8}$' then
    perform public.kermes_log(v_kod, 'sell', 'gecersiz_format', null, p_kaynak);
    return jsonb_build_object('sonuc', 'gecersiz_format', 'kod', left(v_kod, 32));
  end if;
  if not public.kermes_luhn_gecerli(v_kod) then
    perform public.kermes_log(v_kod, 'sell', 'okuma_hatasi', null, p_kaynak);
    return jsonb_build_object('sonuc', 'okuma_hatasi', 'kod', v_kod);
  end if;

  -- ATOMIK adim: yalnizca 'printed' olan satir guncellenir; es zamanli ikinci istek 0 satir gunceller
  update public.kermes_tokens t
     set status = 'sold', sold_at = now(), sold_by = auth.uid()
   where t.code = v_kod and t.status = 'printed'
  returning t.denomination into v_deger;

  if found then
    perform public.kermes_log(v_kod, 'sell', 'ok', null, p_kaynak);
    return jsonb_build_object('sonuc', 'ok', 'kod', v_kod, 'deger', v_deger);
  end if;

  select t.status, t.denomination, t.sold_at into v_durum, v_deger, v_zaman
  from public.kermes_tokens t where t.code = v_kod;
  if not found then
    perform public.kermes_log(v_kod, 'sell', 'bulunamadi', null, p_kaynak);
    return jsonb_build_object('sonuc', 'bulunamadi', 'kod', v_kod);
  end if;
  if v_durum = 'sold' then
    perform public.kermes_log(v_kod, 'sell', 'zaten_satildi', null, p_kaynak);
    return jsonb_build_object('sonuc', 'zaten_satildi', 'kod', v_kod, 'deger', v_deger, 'satis_zamani', v_zaman);
  end if;
  perform public.kermes_log(v_kod, 'sell', 'zaten_sayildi', null, p_kaynak);
  return jsonb_build_object('sonuc', 'zaten_sayildi', 'kod', v_kod, 'deger', v_deger);
end
$$;

-- -------------------------------------------------------------------------------------
-- 7) Sayim
-- -------------------------------------------------------------------------------------
create function public.kermes_say(p_code text, p_stand_id uuid, p_kaynak text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_kod text := btrim(coalesce(p_code, ''));
  v_deger smallint;
  v_durum text;
  v_sonuc text;
begin
  if not public.kermes_yetkili() then
    raise exception 'Kermes islemleri icin yetkiniz yok.' using errcode = '42501';
  end if;
  perform public.kermes_kaynak_kontrol(p_kaynak);
  if not exists (select 1 from public.kermes_stands s where s.id = p_stand_id and s.active) then
    raise exception 'Stand bulunamadi ya da aktif degil.' using errcode = '22023';
  end if;

  if v_kod !~ '^[0-9]{8}$' then
    perform public.kermes_log(v_kod, 'redeem', 'gecersiz_format', p_stand_id, p_kaynak);
    return jsonb_build_object('sonuc', 'gecersiz_format', 'kod', left(v_kod, 32),
                              'stand', public.kermes_stand_ozeti(p_stand_id));
  end if;
  if not public.kermes_luhn_gecerli(v_kod) then
    perform public.kermes_log(v_kod, 'redeem', 'okuma_hatasi', p_stand_id, p_kaynak);
    return jsonb_build_object('sonuc', 'okuma_hatasi', 'kod', v_kod, 'stand', public.kermes_stand_ozeti(p_stand_id));
  end if;

  -- ATOMIK adim: yalnizca 'sold' olan satir guncellenir
  update public.kermes_tokens t
     set status = 'redeemed', redeemed_at = now(), redeemed_stand_id = p_stand_id, redeemed_by = auth.uid()
   where t.code = v_kod and t.status = 'sold'
  returning t.denomination into v_deger;

  if found then
    v_sonuc := 'ok';
  else
    select t.status, t.denomination into v_durum, v_deger from public.kermes_tokens t where t.code = v_kod;
    if not found then
      v_sonuc := 'bulunamadi';
    elsif v_durum = 'printed' then
      v_sonuc := 'supheli'; -- satilmamis fis sayima geldi: durum DEGISMEZ
    else
      v_sonuc := 'zaten_sayildi';
    end if;
  end if;

  perform public.kermes_log(v_kod, 'redeem', v_sonuc, p_stand_id, p_kaynak);
  return jsonb_build_object('sonuc', v_sonuc, 'kod', v_kod, 'deger', v_deger,
                            'stand', public.kermes_stand_ozeti(p_stand_id));
end
$$;

-- -------------------------------------------------------------------------------------
-- 8) Geri alma
-- -------------------------------------------------------------------------------------
-- sold -> printed. Ogretmen: yalnizca kendi sattigi fis ve 10 dakika icinde. Yonetici: herkesinki, her zaman.
create function public.kermes_geri_al_sat(p_code text, p_kaynak text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_kod text := btrim(coalesce(p_code, ''));
  v_deger smallint;
  v_durum text;
  v_kim uuid;
  v_zaman timestamptz;
  v_sonuc text;
begin
  if not public.kermes_yetkili() then
    raise exception 'Kermes islemleri icin yetkiniz yok.' using errcode = '42501';
  end if;
  perform public.kermes_kaynak_kontrol(p_kaynak);

  if v_kod !~ '^[0-9]{8}$' then
    perform public.kermes_log(v_kod, 'undo_sell', 'gecersiz_format', null, p_kaynak);
    return jsonb_build_object('sonuc', 'gecersiz_format', 'kod', left(v_kod, 32));
  end if;
  if not public.kermes_luhn_gecerli(v_kod) then
    perform public.kermes_log(v_kod, 'undo_sell', 'okuma_hatasi', null, p_kaynak);
    return jsonb_build_object('sonuc', 'okuma_hatasi', 'kod', v_kod);
  end if;

  -- Satiri kilitle: ayni anda sayim/satis ile yaris olmaz
  select t.status, t.denomination, t.sold_by, t.sold_at into v_durum, v_deger, v_kim, v_zaman
  from public.kermes_tokens t where t.code = v_kod for update;

  if not found then
    v_sonuc := 'bulunamadi';
  elsif v_durum <> 'sold' then
    v_sonuc := 'geri_alinamaz';
  elsif not public.kermes_yonetici() and v_kim is distinct from auth.uid() then
    v_sonuc := 'yetkisiz_geri_alma';
  elsif not public.kermes_yonetici() and now() - v_zaman > public.kermes_geri_alma_suresi() then
    v_sonuc := 'sure_doldu';
  else
    update public.kermes_tokens t
       set status = 'printed', sold_at = null, sold_by = null
     where t.code = v_kod and t.status = 'sold';
    v_sonuc := 'ok';
  end if;

  perform public.kermes_log(v_kod, 'undo_sell', v_sonuc, null, p_kaynak);
  return jsonb_build_object('sonuc', v_sonuc, 'kod', v_kod, 'deger', v_deger);
end
$$;

-- redeemed -> sold. Ayni kurallar (ogretmen: kendi sayimi ve 10 dakika icinde).
create function public.kermes_geri_al_say(p_code text, p_kaynak text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_kod text := btrim(coalesce(p_code, ''));
  v_deger smallint;
  v_durum text;
  v_kim uuid;
  v_zaman timestamptz;
  v_stand uuid;
  v_sonuc text;
begin
  if not public.kermes_yetkili() then
    raise exception 'Kermes islemleri icin yetkiniz yok.' using errcode = '42501';
  end if;
  perform public.kermes_kaynak_kontrol(p_kaynak);

  if v_kod !~ '^[0-9]{8}$' then
    perform public.kermes_log(v_kod, 'undo_redeem', 'gecersiz_format', null, p_kaynak);
    return jsonb_build_object('sonuc', 'gecersiz_format', 'kod', left(v_kod, 32));
  end if;
  if not public.kermes_luhn_gecerli(v_kod) then
    perform public.kermes_log(v_kod, 'undo_redeem', 'okuma_hatasi', null, p_kaynak);
    return jsonb_build_object('sonuc', 'okuma_hatasi', 'kod', v_kod);
  end if;

  select t.status, t.denomination, t.redeemed_by, t.redeemed_at, t.redeemed_stand_id
    into v_durum, v_deger, v_kim, v_zaman, v_stand
  from public.kermes_tokens t where t.code = v_kod for update;

  if not found then
    v_sonuc := 'bulunamadi';
  elsif v_durum <> 'redeemed' then
    v_sonuc := 'geri_alinamaz';
  elsif not public.kermes_yonetici() and v_kim is distinct from auth.uid() then
    v_sonuc := 'yetkisiz_geri_alma';
  elsif not public.kermes_yonetici() and now() - v_zaman > public.kermes_geri_alma_suresi() then
    v_sonuc := 'sure_doldu';
  else
    update public.kermes_tokens t
       set status = 'sold', redeemed_at = null, redeemed_stand_id = null, redeemed_by = null
     where t.code = v_kod and t.status = 'redeemed';
    v_sonuc := 'ok';
  end if;

  perform public.kermes_log(v_kod, 'undo_redeem', v_sonuc, v_stand, p_kaynak);
  return jsonb_build_object(
    'sonuc', v_sonuc, 'kod', v_kod, 'deger', v_deger,
    'stand', case when v_stand is null then null else public.kermes_stand_ozeti(v_stand) end
  );
end
$$;

-- -------------------------------------------------------------------------------------
-- 9) Rapor (yonetici ve ogretmen)
-- -------------------------------------------------------------------------------------
-- satilan  = durumu sold ya da redeemed olanlar; sayilan = redeemed; harcanmamis = sold (satilip sayilmayan)
-- kaynaklar: okutma = sell/redeem islemleri (geri almalar sayilmaz); toplam = tum okutmalar, basarili = result 'ok'
create function public.kermes_rapor()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_sonuc jsonb;
begin
  if not public.kermes_yetkili() then
    raise exception 'Kermes islemleri icin yetkiniz yok.' using errcode = '42501';
  end if;

  select jsonb_build_object(
    'degerler', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'deger', x.deger,
               'basilan', x.basilan, 'satilan', x.satilan, 'sayilan', x.sayilan,
               'basilan_tl', x.basilan * x.deger, 'satilan_tl', x.satilan * x.deger, 'sayilan_tl', x.sayilan * x.deger
             ) order by x.deger), '[]'::jsonb)
      from (
        select d.deger,
               count(t.id) as basilan,
               count(t.id) filter (where t.status in ('sold', 'redeemed')) as satilan,
               count(t.id) filter (where t.status = 'redeemed') as sayilan
        from (values (5), (10), (20)) as d(deger)
        left join public.kermes_tokens t on t.denomination = d.deger
        group by d.deger
      ) x
    ),
    'kasa', (
      select jsonb_build_object('adet', count(*), 'toplam', coalesce(sum(t.denomination), 0))
      from public.kermes_tokens t where t.status in ('sold', 'redeemed')
    ),
    'harcanmamis', (
      select jsonb_build_object('adet', count(*), 'toplam', coalesce(sum(t.denomination), 0))
      from public.kermes_tokens t where t.status = 'sold'
    ),
    'standlar', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', y.id, 'ad', y.name, 'aktif', y.active, 'adet', y.adet, 'ciro', y.ciro
             ) order by y.name), '[]'::jsonb)
      from (
        select s.id, s.name, s.active, count(t.id) as adet, coalesce(sum(t.denomination), 0) as ciro
        from public.kermes_stands s
        left join public.kermes_tokens t on t.redeemed_stand_id = s.id
        group by s.id, s.name, s.active
      ) y
    ),
    'supheli_sayisi', (select count(*) from public.kermes_scan_log l where l.result = 'supheli'),
    'supheliler', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'kod', z.code, 'stand', z.stand_adi, 'kullanici', z.kullanici, 'kaynak', z.source, 'zaman', z.created_at
             ) order by z.created_at desc), '[]'::jsonb)
      from (
        select l.code, st.name as stand_adi, p.full_name as kullanici, l.source, l.created_at
        from public.kermes_scan_log l
        left join public.kermes_stands st on st.id = l.stand_id
        left join public.wc_staff p on p.id = l.user_id
        where l.result = 'supheli'
        order by l.created_at desc
        limit 200
      ) z
    ),
    'kaynaklar', (
      select jsonb_object_agg(k.kaynak, jsonb_build_object('toplam', k.toplam, 'basarili', k.basarili))
      from (
        select src.kaynak,
               count(l.id) as toplam,
               count(l.id) filter (where l.result = 'ok') as basarili
        from (values ('okuyucu'), ('kamera'), ('elle')) as src(kaynak)
        left join public.kermes_scan_log l on l.source = src.kaynak and l.action in ('sell', 'redeem')
        group by src.kaynak
      ) k
    ),
    'zaman', now()
  ) into v_sonuc;

  return v_sonuc;
end
$$;

-- -------------------------------------------------------------------------------------
-- 10) Sifirlama (yalnizca yonetici)
-- -------------------------------------------------------------------------------------
-- TUM kermes_tokens ve kermes_scan_log kayitlarini siler. kermes_stands'a dokunmaz. GERI ALINAMAZ.
-- (Arayuzde "SIFIRLA" yazdirma onayi ile cagrilacak.)
create function public.kermes_sifirla()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_fis integer;
  v_kayit integer;
begin
  if not public.kermes_yonetici() then
    raise exception 'Bu islem icin yonetici yetkisi gerekir.' using errcode = '42501';
  end if;
  -- "where" kosulu, kosulsuz silmeyi reddeden korumalara takilmamak icin yazildi
  delete from public.kermes_scan_log where id is not null;
  get diagnostics v_kayit = row_count;
  delete from public.kermes_tokens where id is not null;
  get diagnostics v_fis = row_count;
  return jsonb_build_object('silinen_fis', v_fis, 'silinen_kayit', v_kayit);
end
$$;

-- -------------------------------------------------------------------------------------
-- 11) Yetkiler ve RLS
-- -------------------------------------------------------------------------------------
-- Tablolar: once her seyi al
revoke all on public.kermes_stands from public, anon, authenticated;
revoke all on public.kermes_tokens from public, anon, authenticated;
revoke all on public.kermes_scan_log from public, anon, authenticated;

alter table public.kermes_stands enable row level security;
alter table public.kermes_tokens enable row level security;   -- politika YOK: dogrudan erisim kapali
alter table public.kermes_scan_log enable row level security; -- politika YOK: dogrudan erisim kapali

-- Standlar: yonetici + ogretmen okur; yalnizca yonetici ekler/duzenler (yalnizca ad ve aktif); silme yok
grant select on public.kermes_stands to authenticated;
grant insert (name, active) on public.kermes_stands to authenticated;
grant update (name, active) on public.kermes_stands to authenticated;

create policy kermes_stands_select on public.kermes_stands
  for select to authenticated
  using (public.kermes_yetkili());

create policy kermes_stands_insert on public.kermes_stands
  for insert to authenticated
  with check (public.kermes_yonetici());

create policy kermes_stands_update on public.kermes_stands
  for update to authenticated
  using (public.kermes_yonetici())
  with check (public.kermes_yonetici());

-- Fonksiyonlar: anon ve public'ten al
revoke execute on function public.kermes_luhn_gecerli(text) from public, anon;
revoke execute on function public.kermes_luhn_ekle(text) from public, anon;
revoke execute on function public.kermes_kod_uret() from public, anon;
revoke execute on function public.kermes_kaynak_kontrol(text) from public, anon;
revoke execute on function public.kermes_geri_alma_suresi() from public, anon;
revoke execute on function public.kermes_yetkili() from public, anon;
revoke execute on function public.kermes_yonetici() from public, anon;
revoke execute on function public.kermes_log(text, text, text, uuid, text) from public, anon;
revoke execute on function public.kermes_stand_ozeti(uuid) from public, anon;
revoke execute on function public.kermes_uret(integer, integer, integer) from public, anon;
revoke execute on function public.kermes_kodlari_getir(smallint, text, integer, text) from public, anon;
revoke execute on function public.kermes_sat(text, text) from public, anon;
revoke execute on function public.kermes_say(text, uuid, text) from public, anon;
revoke execute on function public.kermes_geri_al_sat(text, text) from public, anon;
revoke execute on function public.kermes_geri_al_say(text, text) from public, anon;
revoke execute on function public.kermes_rapor() from public, anon;
revoke execute on function public.kermes_sifirla() from public, anon;

-- Ic yardimcilari giris yapmis kullanicidan da al (yalnizca diger fonksiyonlar, sahip yetkisiyle kullanir)
revoke execute on function public.kermes_luhn_ekle(text) from authenticated;
revoke execute on function public.kermes_kod_uret() from authenticated;
revoke execute on function public.kermes_kaynak_kontrol(text) from authenticated;
revoke execute on function public.kermes_geri_alma_suresi() from authenticated;
revoke execute on function public.kermes_log(text, text, text, uuid, text) from authenticated;
revoke execute on function public.kermes_stand_ozeti(uuid) from authenticated;

-- Giris yapmis kullanici: yalnizca acik arayuz fonksiyonlari (her biri icerde rolu yine denetler)
grant execute on function public.kermes_luhn_gecerli(text) to authenticated;
grant execute on function public.kermes_yetkili() to authenticated;
grant execute on function public.kermes_yonetici() to authenticated;
grant execute on function public.kermes_uret(integer, integer, integer) to authenticated;
grant execute on function public.kermes_kodlari_getir(smallint, text, integer, text) to authenticated;
grant execute on function public.kermes_sat(text, text) to authenticated;
grant execute on function public.kermes_say(text, uuid, text) to authenticated;
grant execute on function public.kermes_geri_al_sat(text, text) to authenticated;
grant execute on function public.kermes_geri_al_say(text, text) to authenticated;
grant execute on function public.kermes_rapor() to authenticated;
grant execute on function public.kermes_sifirla() to authenticated;

commit;

-- =====================================================================================
-- GERI ALMA (yalnizca kurulum hemen geri alinacaksa; YORUM OLARAK)
-- UYARI: tablolari silmek tum kermes fis ve okutma kayitlarini KALICI olarak siler.
-- =====================================================================================
-- begin;
-- drop function public.kermes_sifirla();
-- drop function public.kermes_rapor();
-- drop function public.kermes_geri_al_say(text, text);
-- drop function public.kermes_geri_al_sat(text, text);
-- drop function public.kermes_say(text, uuid, text);
-- drop function public.kermes_sat(text, text);
-- drop function public.kermes_kodlari_getir(smallint, text, integer, text);
-- drop function public.kermes_uret(integer, integer, integer);
-- drop table public.kermes_scan_log;
-- drop table public.kermes_tokens;
-- drop table public.kermes_stands;
-- drop function public.kermes_stand_ozeti(uuid);
-- drop function public.kermes_log(text, text, text, uuid, text);
-- drop function public.kermes_yonetici();
-- drop function public.kermes_yetkili();
-- drop function public.kermes_geri_alma_suresi();
-- drop function public.kermes_kaynak_kontrol(text);
-- drop function public.kermes_kod_uret();
-- drop function public.kermes_luhn_ekle(text);
-- drop function public.kermes_luhn_gecerli(text);
-- commit;
