-- =====================================================================================
-- KERMES FIS SISTEMI: DOGRULAMA RAPORU (kendini geri alir; kalici hicbir sey yazmaz)
-- =====================================================================================
-- kurulum/08_kermes_tablolari.sql VE kurulum/09_kermes_50_100.sql calistirildiktan sonra tek seferde calistir.
-- (09 sonrasi imzalar: kermes_uret 5 parametreli, rapor 5 deger satirli. 50/100 TL ozel senaryolari D7 dosyasindadir.)
-- Gecici ZZ- test verisi (test fisleri ve test standlari) olusturur, senaryolari dener, sonucu tablo olarak verir ve
-- SONUNDA HER SEYI GERI ALIR (rollback): gercek verinize hicbir sey yazilmaz. COMMIT YOK.
-- SONDA HATA BEKLENIYOR: rapor editorde bir HATA MESAJI olarak gorunur ("BU BIR HATA DEGIL, RAPORDUR").
-- Beklenen: mesajin basinda "RAPORDUR: N / N GECTI" (N ayni sayi) ve her satirda  GECTI .
-- KALDI gorursen o satirin yanindaki mesaji aynen yaz. RAPORDAN ONCE baska bir hata gorursen onu aynen yaz.
-- Editor "current transaction is aborted" derse once  rollback;  calistir.
--
-- DIKKAT: Son senaryo (kermes_sifirla'nin yonetici icin calistigini gosterir) islem icinde TUM kermes fis ve okutma
-- kayitlarini siler; sonunda rollback ile geri gelir. Yine de kermes sirasinda (kasalar calisirken) bu dosyayi
-- CALISTIRMA: islem suresince fis tablosunu kilitler ve kasalari bekletir. Deneme fisleri varken calistirmak guvenlidir.
--
-- CALISTIRMADAN ONCE DOLDURULACAK YERLER (yalnizca SQL Editor'e yapistirdigin kopyada doldur; dosyada birakma):
--   <<YONETICI_KULLANICI_ADI>> : yonetici hesabinin kullanici adi (dosyada 1 yerde gecer)
--   <<OGRETMEN1_UID>>          : aktif bir OGRETMENIN User UID degeri (Authentication > Users)
--   <<OGRETMEN2_UID>>          : BASKA bir aktif ogretmenin User UID degeri (1. ile ayni olmamali)
--   Ogretmenlerin kademe/sube yetkisi olmasi gerekmez. Hicbir kayitlari degismez; yalnizca onlar gibi giris yapmis gibi sinanir.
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
  -- Hicbir personele ait olmayan, rastgele bir kimlik (yetkisiz giris yapmis kullanici)
  perform set_config('zz.yabanci', gen_random_uuid()::text, true);
end
$k$;

-- Test fisleri ve standlari (sahip yetkisiyle, dogrudan). Kodlar 9999-oneki ile yapilir; gercek kodla cakisirsa durur.
do $v$
declare
  v_kodlar text[];
  v_k text;
  i integer;
begin
  v_kodlar := array[
    public.kermes_luhn_ekle('9999001'), public.kermes_luhn_ekle('9999002'), public.kermes_luhn_ekle('9999003'),
    public.kermes_luhn_ekle('9999004'), public.kermes_luhn_ekle('9999005'), public.kermes_luhn_ekle('9999006')
  ];
  foreach v_k in array v_kodlar loop
    if exists (select 1 from public.kermes_tokens where code = v_k) then
      raise exception 'Test kodu % zaten kullanimda. Rapor calistirilmadi.', v_k;
    end if;
  end loop;
  for i in 1 .. 6 loop
    insert into public.kermes_tokens (code, denomination) values (v_kodlar[i], (array[5, 10, 20, 5, 10, 20])[i]);
    perform set_config('zz.k' || i, v_kodlar[i], true);
  end loop;
  -- Okuma hatasi kodu: A kodunun son hanesi degistirilmis
  perform set_config('zz.kodlar', array_to_string(v_kodlar, ','), true);
  perform set_config('zz.kotu', substr(v_kodlar[1], 1, 7) || ((substr(v_kodlar[1], 8, 1)::integer + 1) % 10)::text, true);
  insert into public.kermes_stands (name) values ('ZZ-Stand-1');
  insert into public.kermes_stands (name, active) values ('ZZ-Stand-Pasif', false);
  perform set_config('zz.s1', (select id::text from public.kermes_stands where name = 'ZZ-Stand-1'), true);
  perform set_config('zz.s2', (select id::text from public.kermes_stands where name = 'ZZ-Stand-Pasif'), true);
  perform set_config('zz.stand_sayisi', (select count(*)::text from public.kermes_stands), true);
end
$v$;

-- Yardimci 1: bir komutu belirli rol ve kimlikle dener. beklenen: IZIN (hata vermemeli) ya da HATA (vermeli).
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

-- Yardimci 3: sonuc ureten bir fonksiyon cagrisini (jsonb dondurur) belirli rol ve kimlikle calistirir ve
-- jsonb icindeki 'sonuc' alanini beklenenle karsilastirir. Hata verirse KALDI.
create function pg_temp.sonuc(p_sira integer, p_test text, p_sql text, p_beklenen text, p_rol text, p_sub text) returns void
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
    v_sonuc := case when v_json ->> 'sonuc' = p_beklenen then 'GECTI' else 'KALDI: ' || coalesce(v_json ->> 'sonuc', 'bos') end;
  exception when others then
    execute 'reset role';
    v_sonuc := 'KALDI: ' || sqlerrm;
  end;
  insert into rapor values (p_sira, p_test, 'SONUC ' || p_beklenen, v_sonuc);
end
$f$;

-- Yardimci 4: bir sayim sorgusunu belirli rol ve kimlikle calistirir, sonucu beklenen sayiyla karsilastirir.
create function pg_temp.say(p_sira integer, p_test text, p_sql text, p_beklenen bigint, p_rol text, p_sub text) returns void
language plpgsql
as $f$
declare
  v_say bigint;
  v_sonuc text;
  v_sub text := coalesce(p_sub, current_setting('zz.yonetici'));
begin
  perform set_config('request.jwt.claims', json_build_object('sub', v_sub, 'role', 'authenticated')::text, true);
  begin
    execute format('set local role %I', p_rol);
    execute p_sql into v_say;
    execute 'reset role';
    v_sonuc := case when v_say = p_beklenen then 'GECTI' else 'KALDI: ' || coalesce(v_say::text, 'bos') end;
  exception when others then
    execute 'reset role';
    v_sonuc := 'KALDI: ' || sqlerrm;
  end;
  insert into rapor values (p_sira, p_test, 'SAYI ' || p_beklenen, v_sonuc);
end
$f$;

-- Yardimci 5: test kimligini ayarlar (sahip yetkisiyle yapilan kontrol/duzeltme sorgulari icin)
create function pg_temp.kimlik(p_sub text) returns void
language plpgsql
as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
end
$f$;

-- ---------------------------------------------------------------------------------------------
-- A) Kontrol basamagi (Luhn) ve kod bicimi
-- ---------------------------------------------------------------------------------------------
select pg_temp.kontrol(1, 'Luhn bilinen ornek: 7992739871 -> 79927398713', $q$public.kermes_luhn_ekle('7992739871') = '79927398713'$q$);
select pg_temp.kontrol(2, 'Luhn dogrulama: 79927398713 gecerli, 79927398714 gecersiz', $q$public.kermes_luhn_gecerli('79927398713') and not public.kermes_luhn_gecerli('79927398714')$q$);
select pg_temp.kontrol(3, 'Test kodlari 8 hane ve Luhn gecerli', $q$(select bool_and(code ~ '^[0-9]{8}$' and public.kermes_luhn_gecerli(code)) from public.kermes_tokens where code = any (string_to_array(current_setting('zz.kodlar'), ',')))$q$);
select pg_temp.kontrol(4, 'Uretilen rastgele kodlar (1000 deneme) hep 8 hane ve Luhn gecerli', $q$(select bool_and(c ~ '^[0-9]{8}$' and public.kermes_luhn_gecerli(c)) from (select public.kermes_kod_uret() as c from generate_series(1, 1000)) g)$q$);
select pg_temp.kontrol(5, 'Uretilen rastgele kodlar sirali degil (1000 kodun en az 900''u farkli)', $q$(select count(distinct c) >= 900 from (select public.kermes_kod_uret() as c from generate_series(1, 1000)) g)$q$);
select pg_temp.dene(6, 'Tabloya gecersiz kontrol basamakli kod eklenemez: HATA', $q$insert into public.kermes_tokens (code, denomination) values (current_setting('zz.kotu'), 5)$q$, 'HATA', 'kermes_tokens_code_chk');
select pg_temp.dene(7, 'Tabloya 5/10/20 disinda deger eklenemez: HATA', $q$insert into public.kermes_tokens (code, denomination) values (public.kermes_luhn_ekle('9999101'), 7)$q$, 'HATA', 'kermes_tokens_denomination_chk');
select pg_temp.dene(8, 'Tabloya durumla celisen satir eklenemez (sold ama sold_at bos): HATA', $q$insert into public.kermes_tokens (code, denomination, status) values (public.kermes_luhn_ekle('9999102'), 5, 'sold')$q$, 'HATA', 'kermes_tokens_durum_chk');
select pg_temp.dene(9, 'scan_log: gecersiz kaynak (usb) eklenemez: HATA', $q$insert into public.kermes_scan_log (code, action, result, source) values ('x', 'sell', 'ok', 'usb')$q$, 'HATA', 'kermes_scan_log_source_chk');
select pg_temp.dene(10, 'scan_log: kaynak bos olamaz: HATA', $q$insert into public.kermes_scan_log (code, action, result, source) values ('x', 'sell', 'ok', null)$q$, 'HATA', 'not-null');
select pg_temp.dene(11, 'scan_log: undo_sell ve undo_redeem eylemleri kabul edilir', $q$insert into public.kermes_scan_log (code, action, result, source) values ('x', 'undo_sell', 'ok', 'elle'), ('x', 'undo_redeem', 'ok', 'kamera')$q$, 'IZIN');

-- ---------------------------------------------------------------------------------------------
-- B) Yetkisizlik: anon, yabanci kullanici, dogrudan tablo erisimi
-- ---------------------------------------------------------------------------------------------
select pg_temp.dene(12, 'anon kermes_sat cagiramaz: HATA', $q$select public.kermes_sat(current_setting('zz.k1'), 'elle')$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(13, 'anon kermes_say cagiramaz: HATA', $q$select public.kermes_say(current_setting('zz.k1'), current_setting('zz.s1')::uuid, 'elle')$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(14, 'anon kermes_geri_al_sat cagiramaz: HATA', $q$select public.kermes_geri_al_sat(current_setting('zz.k1'), 'elle')$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(15, 'anon kermes_geri_al_say cagiramaz: HATA', $q$select public.kermes_geri_al_say(current_setting('zz.k1'), 'elle')$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(16, 'anon kermes_rapor cagiramaz: HATA', $q$select public.kermes_rapor()$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(17, 'anon kermes_kodlari_getir cagiramaz: HATA', $q$select * from public.kermes_kodlari_getir()$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(18, 'anon kermes_uret cagiramaz: HATA', $q$select public.kermes_uret(1, 1, 1, 0, 0)$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(19, 'anon kermes_sifirla cagiramaz: HATA', $q$select public.kermes_sifirla()$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(20, 'anon fis tablosunu okuyamaz: HATA', $q$select count(*) from public.kermes_tokens$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(21, 'anon okutma kaydini okuyamaz: HATA', $q$select count(*) from public.kermes_scan_log$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(22, 'anon stand listesini okuyamaz: HATA', $q$select count(*) from public.kermes_stands$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(23, 'Personel olmayan giris yapmis kullanici kermes_sat cagiramaz: HATA', $q$select public.kermes_sat(current_setting('zz.k1'), 'elle')$q$, 'HATA', 'yetkiniz yok', 'authenticated', current_setting('zz.yabanci'));
select pg_temp.dene(24, 'Personel olmayan kullanici kermes_rapor cagiramaz: HATA', $q$select public.kermes_rapor()$q$, 'HATA', 'yetkiniz yok', 'authenticated', current_setting('zz.yabanci'));
select pg_temp.dene(25, 'Ogretmen fis tablosunu dogrudan OKUYAMAZ: HATA', $q$select code from public.kermes_tokens$q$, 'HATA', 'permission denied', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(26, 'Ogretmen okutma kaydini dogrudan OKUYAMAZ: HATA', $q$select * from public.kermes_scan_log$q$, 'HATA', 'permission denied', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(27, 'Ogretmen fis tablosuna dogrudan yazamaz: HATA', $q$update public.kermes_tokens set status = 'printed'$q$, 'HATA', 'permission denied', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(28, 'Ogretmen kod listesi fonksiyonunu CAGIRAMAZ: HATA', $q$select * from public.kermes_kodlari_getir()$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(29, 'Yonetici bile fis tablosunu dogrudan okuyamaz (yalnizca fonksiyonla): HATA', $q$select code from public.kermes_tokens$q$, 'HATA', 'permission denied', 'authenticated', null);
select pg_temp.say(30, 'Yonetici kod listesini fonksiyonla alir ve test kodunu icinde gorur', $q$select count(*) from public.kermes_kodlari_getir(5::smallint, null, 1000, null) where code = current_setting('zz.k1')$q$, 1, 'authenticated', current_setting('zz.yonetici'));
select pg_temp.say(31, 'Kod listesi p_durum suzmesi calisir (sold olan yok -> 0)', $q$select count(*) from public.kermes_kodlari_getir(5::smallint, 'sold', 1000, null) where code = any (string_to_array(current_setting('zz.kodlar'), ','))$q$, 0, 'authenticated', current_setting('zz.yonetici'));
select pg_temp.say(32, 'Kod listesi en cok 1000 satir doner', $q$select (count(*) <= 1000)::int from public.kermes_kodlari_getir(null, null, 999999, null)$q$, 1, 'authenticated', current_setting('zz.yonetici'));

-- ---------------------------------------------------------------------------------------------
-- C) Uretim (yalnizca yonetici) ve gecersiz adetler
-- ---------------------------------------------------------------------------------------------
create temp table onceki_fis as select count(*) as adet from public.kermes_tokens;
select pg_temp.dene(33, 'Ogretmen kermes_uret cagiramaz: HATA', $q$select public.kermes_uret(1, 1, 1, 0, 0)$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(34, 'Yonetici kermes_uret(3, 2, 1, 0, 0) cagirabilir', $q$select public.kermes_uret(3, 2, 1, 0, 0)$q$, 'IZIN', null, 'authenticated', null);
select pg_temp.kontrol(35, 'kermes_uret tam 6 fis ekledi: 3 adet 5 TL, 2 adet 10 TL, 1 adet 20 TL (hepsi printed)', $q$(select count(*) filter (where denomination = 5) = 3 and count(*) filter (where denomination = 10) = 2 and count(*) filter (where denomination = 20) = 1 and count(*) = 6 and bool_and(status = 'printed') from public.kermes_tokens where created_at = now() and not (code = any (string_to_array(current_setting('zz.kodlar'), ','))))$q$);
select pg_temp.kontrol(36, 'Fis sayisi 6 artti (test fisleri haric: onceki + 6)', $q$(select count(*) from public.kermes_tokens) = (select adet from onceki_fis) + 6$q$);
select pg_temp.dene(37, 'Negatif adet: HATA', $q$select public.kermes_uret(-1, 0, 0, 0, 0)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(38, 'Toplam sifir: HATA', $q$select public.kermes_uret(0, 0, 0, 0, 0)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(39, 'Deger basina 5000 ustu: HATA', $q$select public.kermes_uret(5001, 0, 0, 0, 0)$q$, 'HATA', 'Adetler', 'authenticated', null);
select pg_temp.dene(40, 'Bos (null) adet: HATA', $q$select public.kermes_uret(null, 1, 1, 0, 0)$q$, 'HATA', 'Adetler', 'authenticated', null);

-- ---------------------------------------------------------------------------------------------
-- D) Satis (kasa) ve atomiklik
-- ---------------------------------------------------------------------------------------------
select pg_temp.sonuc(41, 'Kasa (ogretmen 1) A fisini satar: ok', $q$select public.kermes_sat(current_setting('zz.k1'), 'okuyucu')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(42, 'A fisi sold, sold_by = ogretmen 1, sold_at dolu', $q$(select status = 'sold' and sold_by = current_setting('zz.o1')::uuid and sold_at is not null from public.kermes_tokens where code = current_setting('zz.k1'))$q$);
-- Atomiklik: ayni fis ikinci bir kasada (ogretmen 2) okutulur; yalnizca ilki basarili olmali
select pg_temp.sonuc(43, 'ATOMIKLIK: ayni fis ikinci kasada okutulunca zaten_satildi', $q$select public.kermes_sat(current_setting('zz.k1'), 'kamera')$q$, 'zaten_satildi', 'authenticated', current_setting('zz.o2'));
select pg_temp.kontrol(44, 'ATOMIKLIK: fis hala ogretmen 1 tarafindan satilmis (ikinci istek ezmedi)', $q$(select sold_by = current_setting('zz.o1')::uuid from public.kermes_tokens where code = current_setting('zz.k1'))$q$);
select pg_temp.kontrol(45, 'ATOMIKLIK: A fisi icin tam 1 adet basarili satis kaydi var', $q$(select count(*) = 1 from public.kermes_scan_log where code = current_setting('zz.k1') and action = 'sell' and result = 'ok')$q$);
select pg_temp.kontrol(46, 'ATOMIKLIK: ikinci deneme zaten_satildi olarak ve kamera kaynagiyla kaydedildi', $q$(select count(*) = 1 from public.kermes_scan_log where code = current_setting('zz.k1') and action = 'sell' and result = 'zaten_satildi' and source = 'kamera')$q$);
select pg_temp.kontrol(47, 'ATOMIKLIK (yapi): satis fonksiyonu tek kosullu UPDATE kullanir (WHERE ... status = printed)', $q$position('t.status = ''printed''' in pg_get_functiondef('public.kermes_sat(text, text)'::regprocedure)) > 0 and position('update public.kermes_tokens' in lower(pg_get_functiondef('public.kermes_sat(text, text)'::regprocedure))) > 0$q$);
select pg_temp.sonuc(48, 'Olmayan kod: bulunamadi', $q$select public.kermes_sat('99997777', 'elle')$q$, 'bulunamadi', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(49, 'Gecersiz kontrol basamagi: okuma_hatasi', $q$select public.kermes_sat(current_setting('zz.kotu'), 'okuyucu')$q$, 'okuma_hatasi', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(50, 'okuma_hatasi fisin durumunu DEGISTIRMEDI ve kayda yazildi', $q$(select count(*) = 1 from public.kermes_scan_log where code = current_setting('zz.kotu') and result = 'okuma_hatasi') and (select status = 'sold' from public.kermes_tokens where code = current_setting('zz.k1'))$q$);
select pg_temp.sonuc(51, '7 haneli kod: gecersiz_format', $q$select public.kermes_sat('1234567', 'elle')$q$, 'gecersiz_format', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(52, 'Harfli kod: gecersiz_format', $q$select public.kermes_sat('ABC12345', 'elle')$q$, 'gecersiz_format', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(53, 'Bos kod: gecersiz_format', $q$select public.kermes_sat('', 'elle')$q$, 'gecersiz_format', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(54, 'Basindaki/sonundaki bosluk temizlenir: B fisi satilir', $q$select public.kermes_sat('  ' || current_setting('zz.k2') || ' ', 'elle')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(55, 'Gecersiz kaynak (usb): HATA', $q$select public.kermes_sat(current_setting('zz.k3'), 'usb')$q$, 'HATA', 'kaynagi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(56, 'Bos kaynak (null): HATA', $q$select public.kermes_sat(current_setting('zz.k3'), null)$q$, 'HATA', 'kaynagi', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(57, 'Gecersiz kaynakli istek fisi degistirmedi (C hala printed)', $q$(select status = 'printed' from public.kermes_tokens where code = current_setting('zz.k3'))$q$);
select pg_temp.kontrol(58, 'Kaynaklar kayda yazildi: okuyucu, kamera ve elle', $q$(select count(distinct source) = 3 from public.kermes_scan_log where action = 'sell' and code in (current_setting('zz.k1'), current_setting('zz.k2'), current_setting('zz.kotu'), '1234567'))$q$);

-- ---------------------------------------------------------------------------------------------
-- E) Sayim: supheli, zaten sayildi, stand
-- ---------------------------------------------------------------------------------------------
select pg_temp.sonuc(59, 'Satilmamis (printed) fis sayimda SUPHELI', $q$select public.kermes_say(current_setting('zz.k3'), current_setting('zz.s1')::uuid, 'okuyucu')$q$, 'supheli', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(60, 'SUPHELI okutma fisin durumunu DEGISTIRMEDI (C hala printed, alanlar bos)', $q$(select status = 'printed' and redeemed_at is null and redeemed_stand_id is null and redeemed_by is null from public.kermes_tokens where code = current_setting('zz.k3'))$q$);
select pg_temp.kontrol(61, 'SUPHELI okutma kayda yazildi (stand ve kaynakla)', $q$(select count(*) = 1 from public.kermes_scan_log where code = current_setting('zz.k3') and action = 'redeem' and result = 'supheli' and stand_id = current_setting('zz.s1')::uuid and source = 'okuyucu')$q$);
select pg_temp.sonuc(62, 'Satilmis fis sayilir: ok (A, stand 1)', $q$select public.kermes_say(current_setting('zz.k1'), current_setting('zz.s1')::uuid, 'okuyucu')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(63, 'A fisi redeemed, stand 1, redeemed_by = ogretmen 1', $q$(select status = 'redeemed' and redeemed_stand_id = current_setting('zz.s1')::uuid and redeemed_by = current_setting('zz.o1')::uuid and redeemed_at is not null from public.kermes_tokens where code = current_setting('zz.k1'))$q$);
select pg_temp.kontrol(64, 'Sayim cevabi stand adedini ve toplamini verir (1 adet, 5 TL)', $q$(select (public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'adet')::int = 1 and (public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'toplam')::int = 5)$q$);
select pg_temp.sonuc(65, 'Ayni fis ikinci kez sayilinca zaten_sayildi', $q$select public.kermes_say(current_setting('zz.k1'), current_setting('zz.s1')::uuid, 'kamera')$q$, 'zaten_sayildi', 'authenticated', current_setting('zz.o2'));
select pg_temp.kontrol(66, 'zaten_sayildi fisin standini/sayicisini DEGISTIRMEDI', $q$(select redeemed_by = current_setting('zz.o1')::uuid from public.kermes_tokens where code = current_setting('zz.k1'))$q$);
select pg_temp.sonuc(67, 'Sayilmis fis tekrar satilamaz: zaten_sayildi', $q$select public.kermes_sat(current_setting('zz.k1'), 'elle')$q$, 'zaten_sayildi', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(68, 'Sayimda gecersiz kontrol basamagi: okuma_hatasi', $q$select public.kermes_say(current_setting('zz.kotu'), current_setting('zz.s1')::uuid, 'okuyucu')$q$, 'okuma_hatasi', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(69, 'Sayimda olmayan kod: bulunamadi', $q$select public.kermes_say('99997785', current_setting('zz.s1')::uuid, 'elle')$q$, 'bulunamadi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(70, 'Pasif standa sayim yapilamaz: HATA', $q$select public.kermes_say(current_setting('zz.k2'), current_setting('zz.s2')::uuid, 'elle')$q$, 'HATA', 'Stand', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(71, 'Olmayan standa sayim yapilamaz: HATA', $q$select public.kermes_say(current_setting('zz.k2'), gen_random_uuid(), 'elle')$q$, 'HATA', 'Stand', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(72, 'Sayimda gecersiz kaynak: HATA', $q$select public.kermes_say(current_setting('zz.k2'), current_setting('zz.s1')::uuid, 'usb')$q$, 'HATA', 'kaynagi', 'authenticated', current_setting('zz.o1'));

-- ---------------------------------------------------------------------------------------------
-- F) Geri alma kurallari (B fisi ogretmen 1 tarafindan satildi, hala sold)
-- ---------------------------------------------------------------------------------------------
select pg_temp.sonuc(73, 'Ogretmen 2, ogretmen 1''in satisini geri alamaz: yetkisiz_geri_alma', $q$select public.kermes_geri_al_sat(current_setting('zz.k2'), 'elle')$q$, 'yetkisiz_geri_alma', 'authenticated', current_setting('zz.o2'));
select pg_temp.kontrol(74, 'Yetkisiz geri alma fisi degistirmedi (B hala sold)', $q$(select status = 'sold' from public.kermes_tokens where code = current_setting('zz.k2'))$q$);
select pg_temp.sonuc(75, 'Ogretmen 1 kendi satisini 10 dk icinde geri alir: ok', $q$select public.kermes_geri_al_sat(current_setting('zz.k2'), 'kamera')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(76, 'Geri alinan B fisi printed ve satis alanlari bos', $q$(select status = 'printed' and sold_at is null and sold_by is null from public.kermes_tokens where code = current_setting('zz.k2'))$q$);
select pg_temp.sonuc(77, 'Satilmamis fis geri alinamaz: geri_alinamaz', $q$select public.kermes_geri_al_sat(current_setting('zz.k2'), 'elle')$q$, 'geri_alinamaz', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(78, 'Sayilmis fisin SATISI geri alinamaz (yalnizca sold -> printed): geri_alinamaz', $q$select public.kermes_geri_al_sat(current_setting('zz.k1'), 'elle')$q$, 'geri_alinamaz', 'authenticated', null);
select pg_temp.sonuc(79, 'Olmayan kodun geri alinmasi: bulunamadi', $q$select public.kermes_geri_al_sat('99997793', 'elle')$q$, 'bulunamadi', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(80, 'Geri almada gecersiz kontrol basamagi: okuma_hatasi', $q$select public.kermes_geri_al_sat(current_setting('zz.kotu'), 'elle')$q$, 'okuma_hatasi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(81, 'Geri almada gecersiz kaynak: HATA', $q$select public.kermes_geri_al_sat(current_setting('zz.k2'), 'usb')$q$, 'HATA', 'kaynagi', 'authenticated', current_setting('zz.o1'));

-- Sure kurali: B fisi yeniden satilir, satis zamani 11 dakika oncesine cekilir (sahip yetkisiyle)
select pg_temp.sonuc(82, 'B fisi yeniden satilir (ogretmen 1)', $q$select public.kermes_sat(current_setting('zz.k2'), 'elle')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
update public.kermes_tokens set sold_at = now() - interval '11 minutes' where code = current_setting('zz.k2');
select pg_temp.sonuc(83, 'Ogretmen, 10 dakikayi gecen KENDI satisini geri alamaz: sure_doldu', $q$select public.kermes_geri_al_sat(current_setting('zz.k2'), 'elle')$q$, 'sure_doldu', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(84, 'sure_doldu fisi degistirmedi (B hala sold)', $q$(select status = 'sold' from public.kermes_tokens where code = current_setting('zz.k2'))$q$);
select pg_temp.sonuc(85, 'Yonetici baskasinin ve suresi gecmis satisini geri alabilir: ok', $q$select public.kermes_geri_al_sat(current_setting('zz.k2'), 'elle')$q$, 'ok', 'authenticated', null);
select pg_temp.kontrol(86, 'Yonetici geri almasi sonrasi B printed', $q$(select status = 'printed' from public.kermes_tokens where code = current_setting('zz.k2'))$q$);

-- Sayim geri alma: A fisi ogretmen 1 tarafindan sayildi (redeemed)
select pg_temp.sonuc(87, 'Ogretmen 2, ogretmen 1''in sayimini geri alamaz: yetkisiz_geri_alma', $q$select public.kermes_geri_al_say(current_setting('zz.k1'), 'elle')$q$, 'yetkisiz_geri_alma', 'authenticated', current_setting('zz.o2'));
select pg_temp.sonuc(88, 'Satilmamis/sayilmamis fisin sayim geri almasi: geri_alinamaz (C printed)', $q$select public.kermes_geri_al_say(current_setting('zz.k3'), 'elle')$q$, 'geri_alinamaz', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(89, 'Sayim geri almada gecersiz kaynak: HATA', $q$select public.kermes_geri_al_say(current_setting('zz.k1'), 'usb')$q$, 'HATA', 'kaynagi', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(90, 'Ogretmen 1 kendi sayimini 10 dk icinde geri alir: ok', $q$select public.kermes_geri_al_say(current_setting('zz.k1'), 'kamera')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(91, 'Geri alinan A fisi sold; sayim alanlari bos, satis alanlari duruyor', $q$(select status = 'sold' and redeemed_at is null and redeemed_stand_id is null and redeemed_by is null and sold_by = current_setting('zz.o1')::uuid from public.kermes_tokens where code = current_setting('zz.k1'))$q$);
select pg_temp.kontrol(92, 'Stand 1 toplami geri almadan sonra 0', $q$(public.kermes_stand_ozeti(current_setting('zz.s1')::uuid) ->> 'adet')::int = 0$q$);
select pg_temp.sonuc(93, 'A fisi yeniden sayilir (ogretmen 1)', $q$select public.kermes_say(current_setting('zz.k1'), current_setting('zz.s1')::uuid, 'okuyucu')$q$, 'ok', 'authenticated', current_setting('zz.o1'));
update public.kermes_tokens set redeemed_at = now() - interval '11 minutes' where code = current_setting('zz.k1');
select pg_temp.sonuc(94, 'Ogretmen, 10 dakikayi gecen KENDI sayimini geri alamaz: sure_doldu', $q$select public.kermes_geri_al_say(current_setting('zz.k1'), 'elle')$q$, 'sure_doldu', 'authenticated', current_setting('zz.o1'));
select pg_temp.sonuc(95, 'Yonetici baskasinin ve suresi gecmis sayimini geri alabilir: ok', $q$select public.kermes_geri_al_say(current_setting('zz.k1'), 'elle')$q$, 'ok', 'authenticated', null);
select pg_temp.kontrol(96, 'Geri almalar kayda yazildi (undo_sell ve undo_redeem, her biri birden fazla kez)', $q$(select count(*) filter (where action = 'undo_sell') >= 3 and count(*) filter (where action = 'undo_redeem') >= 3 from public.kermes_scan_log where code in (current_setting('zz.k1'), current_setting('zz.k2')))$q$);

-- ---------------------------------------------------------------------------------------------
-- G) Rapor
-- ---------------------------------------------------------------------------------------------
select pg_temp.kimlik(current_setting('zz.o1'));
select pg_temp.dene(97, 'Ogretmen kermes_rapor cagirabilir', $q$select public.kermes_rapor()$q$, 'IZIN', null, 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(98, 'Rapor: degerler 5 satir (5, 10, 20, 50, 100), kaynaklar okuyucu/kamera/elle anahtarlari var', $q$(select jsonb_array_length(r -> 'degerler') = 5 and r -> 'kaynaklar' ? 'okuyucu' and r -> 'kaynaklar' ? 'kamera' and r -> 'kaynaklar' ? 'elle' from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(99, 'Rapor: kaynak sayilari kayitla ayni (okuyucu toplam = scan_log sell/redeem okuyucu)', $q$(select (r -> 'kaynaklar' -> 'okuyucu' ->> 'toplam')::bigint = (select count(*) from public.kermes_scan_log where source = 'okuyucu' and action in ('sell', 'redeem')) and (r -> 'kaynaklar' -> 'kamera' ->> 'toplam')::bigint = (select count(*) from public.kermes_scan_log where source = 'kamera' and action in ('sell', 'redeem')) and (r -> 'kaynaklar' -> 'elle' ->> 'toplam')::bigint = (select count(*) from public.kermes_scan_log where source = 'elle' and action in ('sell', 'redeem')) from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(100, 'Rapor: supheli sayisi kayitla ayni ve en az 1 (test supheli okutmasi)', $q$(select (r ->> 'supheli_sayisi')::bigint = (select count(*) from public.kermes_scan_log where result = 'supheli') and (r ->> 'supheli_sayisi')::bigint >= 1 and jsonb_array_length(r -> 'supheliler') >= 1 from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(101, 'Rapor: harcanmamis (sold) toplami tablodaki sold fislerle ayni', $q$(select (r -> 'harcanmamis' ->> 'adet')::bigint = (select count(*) from public.kermes_tokens where status = 'sold') and (r -> 'harcanmamis' ->> 'toplam')::bigint = (select coalesce(sum(denomination), 0) from public.kermes_tokens where status = 'sold') from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(102, 'Rapor: kasa satisi = sold + redeemed fislerin toplami', $q$(select (r -> 'kasa' ->> 'toplam')::bigint = (select coalesce(sum(denomination), 0) from public.kermes_tokens where status in ('sold', 'redeemed')) from (select public.kermes_rapor() as r) x)$q$);
select pg_temp.kontrol(103, 'Rapor: stand 1 satiri var (ZZ-Stand-1)', $q$(select exists (select 1 from jsonb_array_elements(r -> 'standlar') e where e ->> 'ad' = 'ZZ-Stand-1') from (select public.kermes_rapor() as r) x)$q$);

-- ---------------------------------------------------------------------------------------------
-- H) Stand yonetimi (RLS)
-- ---------------------------------------------------------------------------------------------
select pg_temp.say(104, 'Ogretmen stand listesini okur (en az 2 stand)', $q$select (count(*) >= 2)::int from public.kermes_stands$q$, 1, 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(105, 'Ogretmen stand ekleyemez (RLS): HATA', $q$insert into public.kermes_stands (name) values ('ZZ-Ogretmen-Stand')$q$, 'HATA', 'row-level security', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(106, 'Ogretmen stand guncelleyemez (RLS: 0 satir; sayi ayni kalir)', $q$update public.kermes_stands set name = 'ZZ-Degisti' where name = 'ZZ-Stand-1'$q$, 'IZIN', null, 'authenticated', current_setting('zz.o1'));
select pg_temp.kontrol(107, 'Ogretmenin guncelleme denemesi standi degistirmedi', $q$exists (select 1 from public.kermes_stands where name = 'ZZ-Stand-1')$q$);
select pg_temp.dene(108, 'Yonetici stand ekleyebilir', $q$insert into public.kermes_stands (name) values ('ZZ-Yonetici-Stand')$q$, 'IZIN', null, 'authenticated', null);
select pg_temp.dene(109, 'Yonetici standi pasiflestirebilir (guncelleme)', $q$update public.kermes_stands set active = false where name = 'ZZ-Yonetici-Stand'$q$, 'IZIN', null, 'authenticated', null);
select pg_temp.dene(110, 'Ayni ad (buyuk/kucuk harf farkli) ikinci kez eklenemez: HATA', $q$insert into public.kermes_stands (name) values ('zz-stand-1 ')$q$, 'HATA', 'kermes_stands_name_uq', 'authenticated', null);
select pg_temp.dene(111, 'Stand silinemez (yetki yok): HATA', $q$delete from public.kermes_stands where name = 'ZZ-Yonetici-Stand'$q$, 'HATA', 'permission denied', 'authenticated', null);
select pg_temp.dene(112, 'Yonetici standin id sutununu degistiremez: HATA', $q$update public.kermes_stands set id = gen_random_uuid() where name = 'ZZ-Yonetici-Stand'$q$, 'HATA', 'permission denied', 'authenticated', null);

-- ---------------------------------------------------------------------------------------------
-- I) Fonksiyon sertlestirme
-- ---------------------------------------------------------------------------------------------
select pg_temp.kontrol(113, 'Tum kermes_ fonksiyonlarinda search_path sabit', $q$(select bool_and(coalesce(p.proconfig::text, '') like '%search_path%') from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'kermes\_%')$q$);
select pg_temp.kontrol(114, 'anon hicbir kermes_ fonksiyonunu calistiramaz', $q$(select not bool_or(has_function_privilege('anon', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname like 'kermes\_%')$q$);
select pg_temp.kontrol(115, 'authenticated ic yardimcilari (kod_uret, luhn_ekle, kaynak_kontrol, log, stand_ozeti, geri_alma_suresi) calistiramaz', $q$(select not bool_or(has_function_privilege('authenticated', p.oid, 'execute')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('kermes_kod_uret', 'kermes_luhn_ekle', 'kermes_kaynak_kontrol', 'kermes_log', 'kermes_stand_ozeti', 'kermes_geri_alma_suresi'))$q$);
select pg_temp.kontrol(116, 'Satis, sayim ve geri alma fonksiyonlari p_kaynak parametresi alir (kaynak sirasi sabit)', $q$(select count(*) = 4 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('kermes_sat', 'kermes_say', 'kermes_geri_al_sat', 'kermes_geri_al_say') and pg_get_function_arguments(p.oid) like '%p_kaynak text')$q$);
select pg_temp.kontrol(117, 'Uc kermes tablosunda RLS acik', $q$(select count(*) = 3 and bool_and(c.relrowsecurity) from pg_class c where c.relname in ('kermes_stands', 'kermes_tokens', 'kermes_scan_log') and c.relnamespace = 'public'::regnamespace)$q$);
select pg_temp.kontrol(118, 'kermes_tokens ve kermes_scan_log icin hicbir RLS politikasi yok (dogrudan erisim kapali)', $q$(select count(*) = 0 from pg_policies where schemaname = 'public' and tablename in ('kermes_tokens', 'kermes_scan_log'))$q$);

-- ---------------------------------------------------------------------------------------------
-- J) Sifirlama (EN SON: islem icinde butun fis ve kayitlari siler, sonunda rollback)
-- ---------------------------------------------------------------------------------------------
select pg_temp.dene(119, 'Ogretmen kermes_sifirla cagiramaz: HATA', $q$select public.kermes_sifirla()$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(120, 'Personel olmayan kullanici kermes_sifirla cagiramaz: HATA', $q$select public.kermes_sifirla()$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.yabanci'));
select pg_temp.kontrol(121, 'Ogretmenin basarisiz sifirlama denemesi hicbir fis silmedi (6 test fisi duruyor)', $q$(select count(*) = 6 from public.kermes_tokens where code = any (string_to_array(current_setting('zz.kodlar'), ',')))$q$);
select pg_temp.dene(122, 'Yonetici kermes_sifirla cagirabilir', $q$select public.kermes_sifirla()$q$, 'IZIN', null, 'authenticated', null);
select pg_temp.kontrol(123, 'Sifirlama sonrasi fis ve okutma kayitlari tamamen silindi', $q$(select count(*) = 0 from public.kermes_tokens) and (select count(*) = 0 from public.kermes_scan_log)$q$);
select pg_temp.kontrol(124, 'Sifirlama standlara DOKUNMADI (stand sayisi: kurulumdaki + test 108 ile eklenen 1)', $q$(select count(*) = current_setting('zz.stand_sayisi')::int + 1 from public.kermes_stands)$q$);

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
