-- =====================================================================================
-- KERMES 50 TL / 100 TL DEGERLERI: DOGRULAMA RAPORU (kendini geri alir; kalici hicbir sey yazmaz)
-- =====================================================================================
-- kurulum/09_kermes_50_100.sql calistirildiktan sonra tek seferde calistir (D6'dan sonra ya da once fark etmez).
-- Gecici ZZ- test verisi olusturur, senaryolari dener, sonucu tablo olarak verir ve SONUNDA HER SEYI GERI ALIR
-- (rollback): gercek verinize hicbir sey yazilmaz. COMMIT YOK.
-- SONDA HATA BEKLENIYOR: rapor editorde bir HATA MESAJI olarak gorunur ("BU BIR HATA DEGIL, RAPORDUR").
-- Beklenen: mesajin basinda "RAPORDUR: N / N GECTI" (N ayni sayi) ve her satirda  GECTI .
-- KALDI gorursen o satirin yanindaki mesaji aynen yaz. RAPORDAN ONCE baska bir hata gorursen onu aynen yaz.
-- Editor "current transaction is aborted" derse once  rollback;  calistir.
-- Kermes sirasinda (kasalar calisirken) calistirma gerekmez; yine de yalnizca test satirlarina dokunur.
--
-- CALISTIRMADAN ONCE DOLDURULACAK YERLER (yalnizca SQL Editor'e yapistirdigin kopyada doldur; dosyada birakma):
--   <<YONETICI_KULLANICI_ADI>> : yonetici hesabinin kullanici adi (dosyada 1 yerde gecer)
--   <<OGRETMEN1_UID>>          : aktif bir OGRETMENIN User UID degeri (Authentication > Users)
--   <<OGRETMEN2_UID>>          : BASKA bir aktif ogretmenin User UID degeri (1. ile ayni olmamali)
-- =====================================================================================

begin;

create temp table rapor (sira integer, test text, beklenen text, sonuc text);

-- Kimlikler
do $k$
declare
  v_adet integer;
  v_y uuid;
  v_o1 uuid := '<<OGRETMEN1_UID>>'::uuid;
  v_o2 uuid := '<<OGRETMEN2_UID>>'::uuid;
begin
  select count(*), min(id::text)::uuid into v_adet, v_y
  from public.wc_staff
  where role = 'admin' and username = '<<YONETICI_KULLANICI_ADI>>' and is_active;
  if v_adet <> 1 then
    raise exception 'YONETICI KAYDI BULUNAMADI: wc_staff icinde role = admin ve username = <<YONETICI_KULLANICI_ADI>> olan aktif kayit sayisi % (1 olmali). Rapor calistirilmadi.', v_adet;
  end if;
  if v_o1 = v_o2 then
    raise exception 'OGRETMEN1 ve OGRETMEN2 farkli kisiler olmali. Rapor calistirilmadi.';
  end if;
  if (select count(*) from public.wc_staff where id in (v_o1, v_o2) and role = 'teacher' and is_active) <> 2 then
    raise exception 'OGRETMEN BULUNAMADI: iki UID de aktif birer ogretmene ait olmali. Rapor calistirilmadi.';
  end if;
  perform set_config('zz.yonetici', v_y::text, true);
  perform set_config('zz.o1', v_o1::text, true);
  perform set_config('zz.o2', v_o2::text, true);
  perform set_config('zz.yabanci', gen_random_uuid()::text, true);
end
$k$;

-- Test fisleri: SABIT, Luhn gecerli kodlar (yardimci fonksiyon cagirmadan). Gercek bir kodla cakisirsa durur.
--   K1 = 50 TL, K2 = 100 TL, K3 = 100 TL, K4 = 50 TL (dorduncusu setup'ta eklenir),
--   K5 = 50 TL ve K6 = 100 TL testlerde eklenir, K7 = gecersiz deger denemeleri icin.
do $v$
declare
  v_kodlar text[] := array['99998015', '99998023', '99998031', '99998049', '99998056', '99998064', '99998072'];
  v_k text;
begin
  foreach v_k in array v_kodlar loop
    if exists (select 1 from public.kermes_tokens where code = v_k) then
      raise exception 'Test kodu % zaten kullanimda. Rapor calistirilmadi.', v_k;
    end if;
  end loop;
  insert into public.kermes_tokens (code, denomination) values
    ('99998015', 50), ('99998023', 100), ('99998031', 100), ('99998049', 50);
  perform set_config('zz.k1', '99998015', true);
  perform set_config('zz.k2', '99998023', true);
  perform set_config('zz.k3', '99998031', true);
  perform set_config('zz.k4', '99998049', true);
  perform set_config('zz.k5', '99998056', true);
  perform set_config('zz.k6', '99998064', true);
  perform set_config('zz.k7', '99998072', true);
  perform set_config('zz.kodlar', array_to_string(v_kodlar, ','), true);
  insert into public.kermes_stands (name) values ('ZZ-D7-Stand');
  perform set_config('zz.s1', (select id::text from public.kermes_stands where name = 'ZZ-D7-Stand'), true);
end
$v$;

-- Yardimci 1: bir komutu belirli rol ve kimlikle dener. beklenen: IZIN ya da HATA.
create function pg_temp.dene(
  p_sira integer, p_test text, p_sql text, p_beklenen text,
  p_parca text default null, p_rol text default null, p_sub text default null
) returns void
language plpgsql
as $f$
declare
  v_sonuc text;
  v_sub text := coalesce(p_sub, current_setting('zz.yonetici'));
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
  begin
    if p_rol is not null then
      execute format('set local role %I', p_rol);
    end if;
    execute p_sql;
    execute 'reset role';
    v_sonuc := case when p_beklenen = 'IZIN' then 'GECTI' else 'KALDI: hata vermedi' end;
  exception when others then
    execute 'reset role';
    v_sonuc := case
      when p_beklenen = 'HATA' and (p_parca is null or position(p_parca in sqlerrm) > 0) then 'GECTI'
      else 'KALDI: ' || sqlerrm
    end;
  end;
  insert into rapor values (p_sira, p_test, p_beklenen, v_sonuc);
end
$f$;

-- Yardimci 2: bir kosulun dogru olup olmadigini sahip rolunde kontrol eder.
create function pg_temp.kontrol(p_sira integer, p_test text, p_kosul text) returns void
language plpgsql
as $f$
declare
  v_ok boolean;
begin
  execute 'select coalesce(' || p_kosul || ', false)' into v_ok;
  insert into rapor values (p_sira, p_test, 'DOGRU', case when v_ok then 'GECTI' else 'KALDI' end);
end
$f$;

-- Yardimci 3: jsonb dondiren fonksiyonu belirli rol ve kimlikle calistirir; 'sonuc' alanini ve (verilirse)
-- 'deger' alanini karsilastirir.
create function pg_temp.sonuc(
  p_sira integer, p_test text, p_sql text, p_beklenen text, p_rol text, p_sub text, p_deger integer default null
) returns void
language plpgsql
as $f$
declare
  v_json jsonb;
  v_sonuc text;
  v_sub text := coalesce(p_sub, current_setting('zz.yonetici'));
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
  begin
    execute format('set local role %I', p_rol);
    execute p_sql into v_json;
    execute 'reset role';
    if v_json ->> 'sonuc' <> p_beklenen then
      v_sonuc := 'KALDI: sonuc ' || coalesce(v_json ->> 'sonuc', 'bos');
    elsif p_deger is not null and (v_json ->> 'deger')::integer is distinct from p_deger then
      v_sonuc := 'KALDI: deger ' || coalesce(v_json ->> 'deger', 'bos');
    else
      v_sonuc := 'GECTI';
    end if;
  exception when others then
    execute 'reset role';
    v_sonuc := 'KALDI: ' || sqlerrm;
  end;
  insert into rapor values (p_sira, p_test, 'SONUC ' || p_beklenen, v_sonuc);
end
$f$;

-- Yardimci 4: test kimligini ayarlar (sahip yetkisiyle yapilan sorgular icin)
create function pg_temp.kimlik(p_sub text) returns void
language plpgsql
as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
end
$f$;

-- ---------------------------------------------------------------------------------------------
-- A) Tablo kisiti: 50 ve 100 kabul, gecersiz deger red
-- ---------------------------------------------------------------------------------------------
select pg_temp.dene(1, 'Tabloya 50 TL fis eklenebilir', $q$insert into public.kermes_tokens (code, denomination) values (current_setting('zz.k5'), 50)$q$, 'IZIN');
select pg_temp.dene(2, 'Tabloya 100 TL fis eklenebilir', $q$insert into public.kermes_tokens (code, denomination) values (current_setting('zz.k6'), 100)$q$, 'IZIN');
select pg_temp.dene(3, 'Gecersiz deger (7 TL) eklenemez: HATA', $q$insert into public.kermes_tokens (code, denomination) values (current_setting('zz.k7'), 7)$q$, 'HATA', 'kermes_tokens_denomination_chk');
select pg_temp.dene(4, 'Gecersiz deger (200 TL) eklenemez: HATA', $q$insert into public.kermes_tokens (code, denomination) values (current_setting('zz.k7'), 200)$q$, 'HATA', 'kermes_tokens_denomination_chk');
select pg_temp.kontrol(5, 'Kisit tanimi 5, 10, 20, 50 ve 100 degerlerini icerir', $q$(select pg_get_constraintdef(oid) ~ '50' and pg_get_constraintdef(oid) ~ '100' and pg_get_constraintdef(oid) ~ '20' from pg_constraint where conname = 'kermes_tokens_denomination_chk' and conrelid = 'public.kermes_tokens'::regclass)$q$);
select pg_temp.kontrol(6, 'Tablodaki tum fisler gecerli degerde (5, 10, 20, 50, 100)', $q$(select coalesce(bool_and(denomination in (5, 10, 20, 50, 100)), true) from public.kermes_tokens)$q$);

-- ---------------------------------------------------------------------------------------------
-- B) kermes_uret imzasi ve yetkileri
-- ---------------------------------------------------------------------------------------------
select pg_temp.kontrol(7, 'Yeni 5 parametreli kermes_uret(integer x5) var', $q$to_regprocedure('public.kermes_uret(integer, integer, integer, integer, integer)') is not null$q$);
select pg_temp.kontrol(8, 'Eski 3 parametreli kermes_uret(integer x3) artik YOK', $q$to_regprocedure('public.kermes_uret(integer, integer, integer)') is null$q$);
select pg_temp.kontrol(9, 'kermes_uret adinda tam 1 fonksiyon var (cakisma yok)', $q$(select count(*) = 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'kermes_uret')$q$);
select pg_temp.kontrol(10, 'kermes_uret ve kermes_rapor: security definer ve search_path sabit', $q$(select bool_and(p.prosecdef and coalesce(p.proconfig::text, '') like '%search_path%') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('kermes_uret', 'kermes_rapor'))$q$);
select pg_temp.kontrol(11, 'anon bu iki fonksiyonu calistiramaz, authenticated calistirabilir', $q$(select bool_and(not has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('kermes_uret', 'kermes_rapor'))$q$);
select pg_temp.dene(12, 'Ogretmen kermes_uret cagiramaz: HATA', $q$select public.kermes_uret(0, 0, 0, 1, 1)$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(13, 'anon kermes_uret cagiramaz: HATA', $q$select public.kermes_uret(0, 0, 0, 1, 1)$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(14, 'Personel olmayan kullanici kermes_uret cagiramaz: HATA', $q$select public.kermes_uret(0, 0, 0, 1, 1)$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.yabanci'));

-- ---------------------------------------------------------------------------------------------
-- C) Uretim
-- ---------------------------------------------------------------------------------------------
create temp table onceki_fis as select count(*) as adet from public.kermes_tokens;
select pg_temp.kimlik(current_setting('zz.yonetici'));
create temp table uret_sonuc as select public.kermes_uret(1, 1, 1, 2, 3) as r;
select pg_temp.kontrol(15, 'kermes_uret sonucu 5 degerin ayri adetlerini ve toplami verir (1, 1, 1, 2, 3 = 8)', $q$(select (r -> 'uretilen' ->> '5')::int = 1 and (r -> 'uretilen' ->> '10')::int = 1 and (r -> 'uretilen' ->> '20')::int = 1 and (r -> 'uretilen' ->> '50')::int = 2 and (r -> 'uretilen' ->> '100')::int = 3 and (r ->> 'toplam')::int = 8 from uret_sonuc)$q$);
select pg_temp.dene(16, 'Yonetici (authenticated rolu) kermes_uret(0, 0, 0, 0, 1) cagirabilir', $q$select public.kermes_uret(0, 0, 0, 0, 1)$q$, 'IZIN', null, 'authenticated', null);
select pg_temp.kontrol(17, 'Tabloya tam 9 fis eklendi: 5 TL x1, 10 TL x1, 20 TL x1, 50 TL x2, 100 TL x4; hepsi printed ve Luhn gecerli (kod bicimi 8 hane)', $q$(select count(*) = 9 and count(*) filter (where denomination = 5) = 1 and count(*) filter (where denomination = 10) = 1 and count(*) filter (where denomination = 20) = 1 and count(*) filter (where denomination = 50) = 2 and count(*) filter (where denomination = 100) = 4 and bool_and(status = 'printed' and code ~ '^[0-9]{8}$' and public.kermes_luhn_gecerli(code)) and (select count(*) from public.kermes_tokens) = (select adet from onceki_fis) + 9 from public.kermes_tokens where created_at = now() and not (code = any (string_to_array(current_setting('zz.kodlar'), ','))))$q$);
select pg_temp.dene(18, 'Negatif 50 TL adedi: HATA', $q$select public.kermes_uret(0, 0, 0, -1, 0)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(19, '100 TL adedi 5000 ustu: HATA', $q$select public.kermes_uret(0, 0, 0, 0, 5001)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(20, 'Bos (null) 100 TL adedi: HATA', $q$select public.kermes_uret(1, 1, 1, 1, null)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(21, 'Toplam sifir: HATA', $q$select public.kermes_uret(0, 0, 0, 0, 0)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(22, 'Eski 3 parametreli cagri artik calismaz: HATA', $q$select public.kermes_uret(1, 1, 1)$q$, 'HATA', 'does not exist', 'authenticated', null);

-- ---------------------------------------------------------------------------------------------
-- D) Satis ve sayim akisi (50 TL ve 100 TL)
-- ---------------------------------------------------------------------------------------------
select pg_temp.sonuc(23, '50 TL fis satilir: ok, deger 50', $q$select public.kermes_sat(current_setting('zz.k1'), 'okuyucu')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 50);
select pg_temp.sonuc(24, '100 TL fis satilir: ok, deger 100', $q$select public.kermes_sat(current_setting('zz.k2'), 'kamera')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 100);
select pg_temp.sonuc(25, 'Ayni 50 TL fis ikinci kasada: zaten_satildi, deger 50', $q$select public.kermes_sat(current_setting('zz.k1'), 'elle')$q$, 'zaten_satildi', 'authenticated', current_setting('zz.o2'), 50);
select pg_temp.sonuc(26, 'Ikinci 50 TL fis satilir (harcanmamis kalacak): ok', $q$select public.kermes_sat(current_setting('zz.k4'), 'okuyucu')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 50);
select pg_temp.sonuc(27, '50 TL fis sayilir: ok, deger 50', $q$select public.kermes_say(current_setting('zz.k1'), current_setting('zz.s1')::uuid, 'okuyucu')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 50);
select pg_temp.sonuc(28, '100 TL fis sayilir: ok, deger 100', $q$select public.kermes_say(current_setting('zz.k2'), current_setting('zz.s1')::uuid, 'kamera')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 100);
select pg_temp.kontrol(29, 'Stand ozeti: 2 fis ve 150 TL (50 + 100)', $q$(select (public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'adet')::int = 2 and (public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'toplam')::int = 150)$q$);
select pg_temp.sonuc(30, 'Satilmamis 100 TL fis sayimda: supheli, deger 100', $q$select public.kermes_say(current_setting('zz.k3'), current_setting('zz.s1')::uuid, 'okuyucu')$q$, 'supheli', 'authenticated', current_setting('zz.o1'), 100);
select pg_temp.kontrol(31, 'Supheli 100 TL fisin durumu degismedi (printed)', $q$(select status = 'printed' and redeemed_at is null from public.kermes_tokens where code = current_setting('zz.k3'))$q$);

-- ---------------------------------------------------------------------------------------------
-- E) Rapor (5 deger satiri, 50/100 toplamlari)
-- ---------------------------------------------------------------------------------------------
select pg_temp.kimlik(current_setting('zz.o1'));
select pg_temp.dene(32, 'Ogretmen kermes_rapor cagirabilir', $q$select public.kermes_rapor()$q$, 'IZIN', null, 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(33, 'Rapor: degerler tam 5 satir ve sirasi 5, 10, 20, 50, 100', $q$(select (select jsonb_agg(e -> 'deger' order by o) from jsonb_array_elements(r -> 'degerler') with ordinality t(e, o)) = '[5, 10, 20, 50, 100]'::jsonb and jsonb_array_length(r -> 'degerler') = 5 from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(34, 'Rapor: her degerin basilan/satilan/sayilan adedi ve TL tutari tabloyla ayni', $q$(select bool_and((e ->> 'basilan')::bigint = (select count(*) from public.kermes_tokens t where t.denomination = (e ->> 'deger')::int) and (e ->> 'satilan')::bigint = (select count(*) from public.kermes_tokens t where t.denomination = (e ->> 'deger')::int and t.status in ('sold', 'redeemed')) and (e ->> 'sayilan')::bigint = (select count(*) from public.kermes_tokens t where t.denomination = (e ->> 'deger')::int and t.status = 'redeemed') and (e ->> 'basilan_tl')::bigint = (e ->> 'basilan')::bigint * (e ->> 'deger')::int and (e ->> 'satilan_tl')::bigint = (e ->> 'satilan')::bigint * (e ->> 'deger')::int and (e ->> 'sayilan_tl')::bigint = (e ->> 'sayilan')::bigint * (e ->> 'deger')::int) from (select public.kermes_rapor() as r) x, jsonb_array_elements(x.r -> 'degerler') e)$q$);
select pg_temp.kontrol(35, 'Rapor: kasa toplam satisi sold + redeemed fislerin TL toplamina esit (50 ve 100 dahil)', $q$(select (r -> 'kasa' ->> 'toplam')::bigint = (select coalesce(sum(denomination), 0) from public.kermes_tokens where status in ('sold', 'redeemed')) from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(36, 'Rapor: ZZ-D7-Stand satiri 2 fis ve 150 TL ciro', $q$(select exists (select 1 from jsonb_array_elements(r -> 'standlar') e where e ->> 'ad' = 'ZZ-D7-Stand' and (e ->> 'adet')::int = 2 and (e ->> 'ciro')::int = 150) from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(37, 'Rapor: harcanmamis (satildi, sayilmadi) tabloyla ayni ve ZZ 50 TL fisi iceriyor', $q$(select (r -> 'harcanmamis' ->> 'adet')::bigint = (select count(*) from public.kermes_tokens where status = 'sold') and (r -> 'harcanmamis' ->> 'toplam')::bigint = (select coalesce(sum(denomination), 0) from public.kermes_tokens where status = 'sold') and (r -> 'harcanmamis' ->> 'toplam')::bigint >= 50 from (select public.kermes_rapor() as r) x)$q$);

-- ---------------------------------------------------------------------------------------------
-- F) Geri alma (50 TL ve 100 TL)
-- ---------------------------------------------------------------------------------------------
select pg_temp.sonuc(38, 'Ogretmen 1 kendi 50 TL satisini geri alir: ok, deger 50', $q$select public.kermes_geri_al_sat(current_setting('zz.k4'), 'elle')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 50);
select pg_temp.sonuc(39, 'Ogretmen 1 kendi 100 TL sayimini geri alir: ok, deger 100', $q$select public.kermes_geri_al_say(current_setting('zz.k2'), 'elle')$q$, 'ok', 'authenticated', current_setting('zz.o1'), 100);
select pg_temp.kontrol(40, 'Geri almalardan sonra: 50 TL fis printed, 100 TL fis sold, stand 1 fis ve 50 TL', $q$(select (select status from public.kermes_tokens where code = current_setting('zz.k4')) = 'printed' and (select status from public.kermes_tokens where code = current_setting('zz.k2')) = 'sold' and (public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'adet')::int = 1 and (public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'toplam')::int = 50)$q$);

-- ---------------------------------------------------------------------------------------------
-- Rapor: butun satirlar tek metne birlestirilir ve HATA MESAJI olarak verilir (islem boylece geri alinir).
-- ---------------------------------------------------------------------------------------------
do $r$
declare
  v_gecti integer;
  v_toplam integer;
  v_satirlar text;
begin
  select count(*) filter (where sonuc = 'GECTI'), count(*) into v_gecti, v_toplam from rapor;
  select string_agg(lpad(sira::text, 3, '0') || ') ' || test || '  =>  ' || sonuc, chr(10) order by sira)
    into v_satirlar from rapor;
  raise exception '%', 'BU BIR HATA DEGIL, RAPORDUR: ' || v_gecti || ' / ' || v_toplam || ' GECTI'
    || chr(10) || chr(10) || v_satirlar
    || chr(10) || chr(10) || 'OZET: ' || v_gecti || ' / ' || v_toplam || ' GECTI'
    || chr(10) || '(Islem geri alindi; kalici hicbir sey yazilmadi.)';
end
$r$;

rollback;
