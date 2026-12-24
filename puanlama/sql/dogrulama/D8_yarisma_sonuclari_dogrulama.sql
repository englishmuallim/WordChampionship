-- =====================================================================================
-- YARISMA SONUCLARI (TOREN SAHNESI): DOGRULAMA RAPORU (kendini geri alir; kalici hicbir sey yazmaz)
-- =====================================================================================
-- kurulum/10_yarisma_sonuclari.sql VE kurulum/11_tek_yarisma.sql calistirildiktan sonra tek seferde calistir.
-- (11'den once calistirilirsa eski fonksiyonlar bulunur ve rapor KALDI verir; once 11'i calistir.)
-- Gecici ZZ- test isimleri yazar, senaryolari dener, sonucu tablo olarak verir ve SONUNDA HER SEYI GERI ALIR
-- (rollback): girilmis gercek isimler ve sahne durumu degismeden kalir. COMMIT YOK.
-- SONDA HATA BEKLENIYOR: rapor editorde bir HATA MESAJI olarak gorunur ("BU BIR HATA DEGIL, RAPORDUR").
-- Beklenen: mesajin basinda "RAPORDUR: N / N GECTI" (N ayni sayi) ve her satirda  GECTI .
-- KALDI gorursen o satirin yanindaki mesaji aynen yaz. RAPORDAN ONCE baska bir hata gorursen onu aynen yaz.
-- Editor "current transaction is aborted" derse once  rollback;  calistir.
-- Toren sirasinda calistirma: sahne durumu islem icinde degisir ama geri alinir; yine de toren bitene kadar bekle.
--
-- CALISTIRMADAN ONCE DOLDURULACAK YERLER (yalnizca SQL Editor'e yapistirdigin kopyada doldur; dosyada birakma):
--   <<YONETICI_KULLANICI_ADI>> : yonetici hesabinin kullanici adi (dosyada 1 yerde gecer)
--   <<OGRETMEN1_UID>>          : aktif bir OGRETMENIN User UID degeri (Authentication > Users)
-- =====================================================================================

begin;

create temp table rapor (sira numeric, test text, beklenen text, sonuc text);

do $k$
declare
  v_adet integer;
  v_y uuid;
  v_o1 uuid := '<<OGRETMEN1_UID>>'::uuid;
begin
  select count(*), min(id::text)::uuid into v_adet, v_y
  from public.wc_staff
  where role = 'admin' and username = '<<YONETICI_KULLANICI_ADI>>' and is_active;
  if v_adet <> 1 then
    raise exception 'YONETICI KAYDI BULUNAMADI: aktif yonetici kaydi sayisi % (1 olmali). Rapor calistirilmadi.', v_adet;
  end if;
  if (select count(*) from public.wc_staff where id = v_o1 and role = 'teacher' and is_active) <> 1 then
    raise exception 'OGRETMEN BULUNAMADI: UID aktif bir ogretmene ait olmali. Rapor calistirilmadi.';
  end if;
  perform set_config('zz.yonetici', v_y::text, true);
  perform set_config('zz.o1', v_o1::text, true);
  perform set_config('zz.yabanci', gen_random_uuid()::text, true);
end
$k$;

-- Yardimci 1: bir komutu belirli rol ve kimlikle dener. beklenen: IZIN ya da HATA.
create function pg_temp.dene(
  p_sira numeric, p_test text, p_sql text, p_beklenen text,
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
create function pg_temp.kontrol(p_sira numeric, p_test text, p_kosul text) returns void
language plpgsql
as $f$
declare
  v_ok boolean;
begin
  execute 'select coalesce(' || p_kosul || ', false)' into v_ok;
  insert into rapor values (p_sira, p_test, 'DOGRU', case when v_ok then 'GECTI' else 'KALDI' end);
end
$f$;

-- Yardimci 3: kimligi ayarlar
create function pg_temp.kimlik(p_sub text) returns void
language plpgsql
as $f$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', p_sub, 'role', 'authenticated')::text, true);
end
$f$;

-- Yardimci 4: sahne durumunu anon rolunun gozuyle metin olarak alir (yetki ve icerik kontrolu icin)
create function pg_temp.sahne_metni() returns text
language plpgsql
as $f$
declare
  v_m text;
begin
  set local role anon;
  select public.wc_sahne_durum()::text into v_m;
  reset role;
  return v_m;
end
$f$;

-- ---------------------------------------------------------------------------------------------
-- Test verisi (yonetici olarak yazilir)
-- ---------------------------------------------------------------------------------------------
select pg_temp.kimlik(current_setting('zz.yonetici'));
select public.wc_sonuc_yeni_yarisma();
select public.wc_sonuc_basliklar_yaz('ZZ-Vurgulu', 'ZZ-Yarisma-Adi', 'ZZ-Alt-Satir', 2);
select public.wc_sonuc_isim_yaz(1, 'ZZ-Birinci-A', 'ZZ-Okul-A');
select public.wc_sonuc_isim_yaz(2, 'ZZ-Ikinci-A', 'ZZ-Okul-B');
select public.wc_sonuc_isim_yaz(3, 'ZZ-Ucuncu-A', 'ZZ-Okul-C');

-- ---------------------------------------------------------------------------------------------
-- A) Nesneler ve yetkiler
-- ---------------------------------------------------------------------------------------------
select pg_temp.kontrol(1, 'Tablolar var: 9 isim satiri ve 1 ayar satiri', $q$(select count(*) = 9 from public.wc_sonuc_isimler) and (select count(*) = 1 from public.wc_sonuc_ayar)$q$);
select pg_temp.kontrol(2, 'Iki tabloda satir guvenligi (RLS) acik', $q$(select bool_and(relrowsecurity) from pg_class where oid in ('public.wc_sonuc_isimler'::regclass, 'public.wc_sonuc_ayar'::regclass))$q$);
select pg_temp.kontrol(3, 'anon ve authenticated tablolara hicbir yetkiye sahip degil', $q$not exists (select 1 from information_schema.role_table_grants where table_schema = 'public' and table_name in ('wc_sonuc_isimler', 'wc_sonuc_ayar') and grantee in ('anon', 'authenticated', 'PUBLIC'))$q$);
select pg_temp.kontrol(4, 'Tablolarda hic politika yok', $q$not exists (select 1 from pg_policies where schemaname = 'public' and tablename in ('wc_sonuc_isimler', 'wc_sonuc_ayar'))$q$);
select pg_temp.kontrol(5, 'Ayar tablosunda vurgulu_baslik, yarisma_adi, alt_satir, koordinator_okul sutunlari var', $q$(select count(*) = 4 from information_schema.columns where table_schema = 'public' and table_name = 'wc_sonuc_ayar' and column_name in ('vurgulu_baslik', 'yarisma_adi', 'alt_satir', 'koordinator_okul'))$q$);
select pg_temp.kontrol(6, 'Tam 7 fonksiyon var (eski 4 parametreli isim_yaz kalmamis), hepsi security definer ve search_path sabit', $q$(select count(*) = 7 and bool_and(p.prosecdef and coalesce(p.proconfig::text, '') like '%search_path%') from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('wc_sonuc_yonetici', 'wc_sonuc_oku', 'wc_sonuc_isim_yaz', 'wc_sonuc_basliklar_yaz', 'wc_sonuc_adim_git', 'wc_sonuc_yeni_yarisma', 'wc_sahne_durum'))$q$);
select pg_temp.kontrol(7, 'Eski wc_sonuc_kurum_yaz ve wc_sonuc_temizle kaldirilmis', $q$not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('wc_sonuc_kurum_yaz', 'wc_sonuc_temizle'))$q$);
select pg_temp.kontrol(8, 'anon YALNIZCA wc_sahne_durum fonksiyonunu calistirabilir', $q$(select array_agg(p.proname::text order by p.proname::text) = array['wc_sahne_durum']::text[] from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like any (array['wc_sonuc%', 'wc_sahne%']) and has_function_privilege('anon', p.oid, 'execute'))$q$);
select pg_temp.kontrol(9, 'authenticated tum fonksiyonlari calistirabilir; wc_sonuc_yonetici (ic yardimci) calistiramaz', $q$(select bool_and(has_function_privilege('authenticated', p.oid, 'execute') = (p.proname <> 'wc_sonuc_yonetici')) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like any (array['wc_sonuc%', 'wc_sahne%']))$q$);
select pg_temp.dene(10, 'anon sahne durumunu alabilir', $q$select public.wc_sahne_durum()$q$, 'IZIN', null, 'anon');
select pg_temp.dene(11, 'anon isim tablosunu okuyamaz: HATA', $q$select * from public.wc_sonuc_isimler$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(12, 'anon ayar tablosunu okuyamaz: HATA', $q$select * from public.wc_sonuc_ayar$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(13, 'anon wc_sonuc_oku cagiramaz: HATA', $q$select public.wc_sonuc_oku()$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(14, 'anon adim degistiremez: HATA', $q$select public.wc_sonuc_adim_git(1)$q$, 'HATA', 'permission denied', 'anon');
select pg_temp.dene(15, 'anon yeni yarisma baslatamaz: HATA', $q$select public.wc_sonuc_yeni_yarisma()$q$, 'HATA', 'permission denied', 'anon');

-- ---------------------------------------------------------------------------------------------
-- B) Yonetici disi kullanicilar reji islemlerini yapamaz
-- ---------------------------------------------------------------------------------------------
select pg_temp.dene(16, 'Ogretmen wc_sonuc_oku cagiramaz: HATA', $q$select public.wc_sonuc_oku()$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(17, 'Ogretmen adim degistiremez: HATA', $q$select public.wc_sonuc_adim_git(1)$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(18, 'Ogretmen isim yazamaz: HATA', $q$select public.wc_sonuc_isim_yaz(1, 'ZZ-x', 'ZZ-y')$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(19, 'Ogretmen basliklari yazamaz: HATA', $q$select public.wc_sonuc_basliklar_yaz('a', 'b', 'c', null)$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(20, 'Ogretmen yeni yarisma baslatamaz: HATA', $q$select public.wc_sonuc_yeni_yarisma()$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.o1'));
select pg_temp.dene(21, 'Personel olmayan kullanici adim degistiremez: HATA', $q$select public.wc_sonuc_adim_git(1)$q$, 'HATA', 'yonetici yetkisi', 'authenticated', current_setting('zz.yabanci'));
select pg_temp.dene(22, 'Yonetici wc_sonuc_oku cagirabilir', $q$select public.wc_sonuc_oku()$q$, 'IZIN', null, 'authenticated', null);
select pg_temp.kimlik(current_setting('zz.yonetici'));
select pg_temp.kontrol(23, 'wc_sonuc_oku: 3 kisi (yalniz yarisma 1), metinler, koordinator okul (2) ve adim alanlari var', $q$(select jsonb_array_length(r -> 'kisiler') = 3 and r ->> 'vurgulu' = 'ZZ-Vurgulu' and r ->> 'yarisma_adi' = 'ZZ-Yarisma-Adi' and r ->> 'alt_satir' = 'ZZ-Alt-Satir' and (r ->> 'okul')::int = 2 and r ? 'adim' and r ? 'surum' from (select public.wc_sonuc_oku() as r) x)$q$);

-- ---------------------------------------------------------------------------------------------
-- C) Sahneye yalnizca gorunmesi gerekenler gider (adimlar: -1 bekle, 0 baslik, 1 = 3., 2 = 2., 3 = 1., 4 = kursu)
-- ---------------------------------------------------------------------------------------------
select public.wc_sonuc_adim_git(-1);
select pg_temp.kontrol(24, 'Bekleme: tur = bekle, hicbir isim yok; vurgulu baslik, yarisma adi, alt satir ve koordinator okul (2) var', $q$pg_temp.sahne_metni() !~ 'ZZ-(Birinci|Ikinci|Ucuncu)' and pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'tur' = 'bekle' and pg_temp.sahne_metni()::jsonb ->> 'vurgulu' = 'ZZ-Vurgulu' and pg_temp.sahne_metni()::jsonb ->> 'yarisma_adi' = 'ZZ-Yarisma-Adi' and pg_temp.sahne_metni()::jsonb ->> 'alt_satir' = 'ZZ-Alt-Satir' and (pg_temp.sahne_metni()::jsonb ->> 'okul')::int = 2$q$);
select public.wc_sonuc_adim_git(0);
select pg_temp.kontrol(25, 'Baslik adimi: tur = baslik, hicbir isim yok, okul da yok', $q$pg_temp.sahne_metni() !~ 'ZZ-(Birinci|Ikinci|Ucuncu|Okul)' and pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'tur' = 'baslik'$q$);
select public.wc_sonuc_adim_git(1);
select pg_temp.kontrol(26, 'Adim 1 (3. aciklaniyor): yalnizca 3. kisi, canli = false', $q$pg_temp.sahne_metni() like '%ZZ-Ucuncu-A%' and pg_temp.sahne_metni() !~ 'ZZ-(Birinci|Ikinci)' and (pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'sira')::int = 3 and not (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select public.wc_sonuc_adim_git(2);
select pg_temp.kontrol(27, 'Adim 2 (2. aciklaniyor): yalnizca 2. kisi, canli = false', $q$pg_temp.sahne_metni() like '%ZZ-Ikinci-A%' and pg_temp.sahne_metni() !~ 'ZZ-(Birinci|Ucuncu)' and (pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'sira')::int = 2 and not (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select public.wc_sonuc_adim_git(3);
select pg_temp.kontrol(28, 'Adim 3 (1. aciklaniyor): yalnizca 1. kisi; canli = true (ileri gidildi)', $q$pg_temp.sahne_metni() like '%ZZ-Birinci-A%' and pg_temp.sahne_metni() !~ 'ZZ-(Ikinci|Ucuncu)' and (pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'sira')::int = 1 and (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select public.wc_sonuc_adim_git(4);
select pg_temp.kontrol(29, 'Kursu: uc kisi 1., 2., 3. sirasiyla; canli = false', $q$(select array(select e ->> 'isim' from jsonb_array_elements(pg_temp.sahne_metni()::jsonb -> 'ekran' -> 'kisiler') e)) = array['ZZ-Birinci-A', 'ZZ-Ikinci-A', 'ZZ-Ucuncu-A'] and not (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select public.wc_sonuc_adim_git(3);
select pg_temp.kontrol(30, 'Geri gidilince (4 -> 3) canli = false (davul calmaz)', $q$not (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean and (pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'sira')::int = 1$q$);
select public.wc_sonuc_adim_git(3);
select pg_temp.kontrol(31, 'Ayni adima tekrar gidilince canli = false', $q$not (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select public.wc_sonuc_adim_git(2);
select public.wc_sonuc_adim_git(3);
select pg_temp.kontrol(32, 'Geriden sonra tekrar ileri (2 -> 3): canli = true', $q$(pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select public.wc_sonuc_isim_yaz(2, '', '');
select public.wc_sonuc_adim_git(2);
select pg_temp.kontrol(33, 'Bos 2. derece: isim bos metin olarak gelir (hata yok), baska isim yok', $q$pg_temp.sahne_metni()::jsonb -> 'ekran' -> 'kisi' ->> 'isim' = '' and pg_temp.sahne_metni() !~ 'ZZ-(Birinci|Ucuncu)'$q$);
select public.wc_sonuc_isim_yaz(2, 'ZZ-Ikinci-A', 'ZZ-Okul-B');
select pg_temp.kontrol(34, 'Ayni adimda isim duzeltilince sahne yeni ismi gorur (surum degismeden)', $q$pg_temp.sahne_metni()::jsonb -> 'ekran' -> 'kisi' ->> 'isim' = 'ZZ-Ikinci-A'$q$);
update public.wc_sonuc_ayar set adim = 9 where id = 1;
select pg_temp.kontrol(35, 'Gecersiz (eski akistan kalan) adim 9: sahne hata vermez, bekleme ekranini gosterir, isim yok', $q$pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'tur' = 'bekle' and pg_temp.sahne_metni() !~ 'ZZ-(Birinci|Ikinci|Ucuncu)'$q$);

-- ---------------------------------------------------------------------------------------------
-- D) Surum, dogrulama, basliklar ve yeni yarisma
-- ---------------------------------------------------------------------------------------------
select public.wc_sonuc_adim_git(0);
create temp table onceki_surum as select (public.wc_sonuc_oku() ->> 'surum')::bigint as s;
select public.wc_sonuc_adim_git(1);
select pg_temp.kontrol(36, 'Her adim degisiminde surum 1 artar', $q$(public.wc_sonuc_oku() ->> 'surum')::bigint = (select s from onceki_surum) + 1$q$);
select pg_temp.dene(37, 'Adim 5: HATA', $q$select public.wc_sonuc_adim_git(5)$q$, 'HATA', 'Adim', 'authenticated', null);
select pg_temp.dene(38, 'Adim -2: HATA', $q$select public.wc_sonuc_adim_git(-2)$q$, 'HATA', 'Adim', 'authenticated', null);
select pg_temp.dene(39, 'Adim bos (null): HATA', $q$select public.wc_sonuc_adim_git(null)$q$, 'HATA', 'Adim', 'authenticated', null);
select pg_temp.dene(40, 'Derece 4: HATA', $q$select public.wc_sonuc_isim_yaz(4, 'ZZ-x', '')$q$, 'HATA', 'arasinda', 'authenticated', null);
select pg_temp.dene(41, 'Derece 0: HATA', $q$select public.wc_sonuc_isim_yaz(0, 'ZZ-x', '')$q$, 'HATA', 'arasinda', 'authenticated', null);
select pg_temp.dene(42, '201 karakterlik isim: HATA', $q$select public.wc_sonuc_isim_yaz(1, repeat('a', 201), '')$q$, 'HATA', '200', 'authenticated', null);
select pg_temp.dene(43, '201 karakterlik yarisma adi: HATA', $q$select public.wc_sonuc_basliklar_yaz('a', repeat('a', 201), 'c', null)$q$, 'HATA', '200', 'authenticated', null);
select pg_temp.dene(43.1, 'Koordinator okul 4: HATA', $q$select public.wc_sonuc_basliklar_yaz('a', 'b', 'c', 4)$q$, 'HATA', 'Koordinator okul', 'authenticated', null);
select pg_temp.dene(43.2, 'Koordinator okul 0: HATA', $q$select public.wc_sonuc_basliklar_yaz('a', 'b', 'c', 0)$q$, 'HATA', 'Koordinator okul', 'authenticated', null);
select public.wc_sonuc_isim_yaz(3, '  ZZ-Bosluklu  ', ' ');
select pg_temp.kontrol(44, 'Isim bas ve sondaki bosluklar kirpilir', $q$(select isim = 'ZZ-Bosluklu' and okul = '' from public.wc_sonuc_isimler where yarisma = 1 and derece = 3)$q$);
select public.wc_sonuc_basliklar_yaz('  ZZ-V2  ', '  ZZ-Y2  ', '  ZZ-A2  ', null);
select pg_temp.kontrol(45, 'Basliklar kirpilarak kaydedilir; koordinator okul bos (null) yazilabilir ve sahne durumunda gorunur', $q$pg_temp.sahne_metni()::jsonb ->> 'vurgulu' = 'ZZ-V2' and pg_temp.sahne_metni()::jsonb ->> 'yarisma_adi' = 'ZZ-Y2' and pg_temp.sahne_metni()::jsonb ->> 'alt_satir' = 'ZZ-A2' and (pg_temp.sahne_metni()::jsonb -> 'okul') = 'null'::jsonb$q$);
select public.wc_sonuc_basliklar_yaz('ZZ-Vurgulu', 'ZZ-Yarisma-Adi', 'ZZ-Alt-Satir', 3);
update public.wc_sonuc_isimler set isim = 'ZZ-Eski-2', okul = 'ZZ-Eski-2' where yarisma = 2 and derece = 1;
select public.wc_sonuc_adim_git(3);
select public.wc_sonuc_yeni_yarisma();
select pg_temp.kontrol(46, 'Yeni yarisma: tum isimler bos (eski 2. ve 3. yarisma satirlari dahil), yarisma adi bos', $q$(select count(*) = 0 from public.wc_sonuc_isimler where isim <> '' or okul <> '') and (select yarisma_adi = '' from public.wc_sonuc_ayar where id = 1)$q$);
select pg_temp.kontrol(47, 'Yeni yarisma: vurgulu baslik ve alt satir kalir; koordinator okul secimi temizlenir (bos)', $q$(select vurgulu_baslik = 'ZZ-Vurgulu' and alt_satir = 'ZZ-Alt-Satir' and koordinator_okul is null from public.wc_sonuc_ayar where id = 1)$q$);
select pg_temp.kontrol(48, 'Yeni yarisma: adim = -1, sahne = bekle, canli = false', $q$(public.wc_sonuc_oku() ->> 'adim')::int = -1 and pg_temp.sahne_metni()::jsonb -> 'ekran' ->> 'tur' = 'bekle' and not (pg_temp.sahne_metni()::jsonb ->> 'canli')::boolean$q$);
select pg_temp.kontrol(49, 'Yeni yarisma sonrasi 9 isim satiri hala var (satirlar silinmez)', $q$(select count(*) = 9 from public.wc_sonuc_isimler)$q$);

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
