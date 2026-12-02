-- =====================================================================================
-- KERMES: 50 TL VE 100 TL FIS DEGERLERI EKLEME
-- =====================================================================================
-- BU DOSYA KALICI DEGISIKLIK YAPAR. 08_kermes_tablolari.sql CALISTIRILDIKTAN SONRA calistirilir.
-- 08 dosyasina dokunmaz; yalnizca asagidaki uc nesneyi degistirir. Mevcut fislere, kayitlara, standlara ve
-- diger fonksiyonlara dokunmaz. Tek islemdedir (begin ... commit): hata olursa hicbir sey degismez.
-- YENIDEN CALISTIRILAMAZ (ikinci calistirmada "kermes_uret(integer, integer, integer) yok" hatasi verir; zararsizdir).
-- Calistirdiktan sonra dogrulama/D6_kermes_dogrulama.sql ve dogrulama/D7_kermes_50_100_dogrulama.sql calistirilir.
--
-- NE DEGISIR
--   1) kermes_tokens_denomination_chk kisiti: denomination in (5, 10, 20)  ->  (5, 10, 20, 50, 100).
--      Mevcut satirlarin hepsi 5/10/20 oldugu icin yeni kisita uyar.
--   2) kermes_uret: ESKI 3 parametreli kermes_uret(integer, integer, integer) SILINIR; yerine
--      kermes_uret(p5, p10, p20, p50, p100) gelir (varsayilan deger YOK, cagiran hepsini verir). Kurallar ayni:
--      yalnizca yonetici, her deger 0..5000, toplam en az 1, her cagri EK fis uretir. Sonuc jsonb:
--      { "uretilen": { "5": n, "10": n, "20": n, "50": n, "100": n }, "toplam": n }
--   3) kermes_rapor: deger listesi 5 satir (5, 10, 20, 50, 100). Cikti yapisi ayni, "degerler" dizisi 5 eleman.
--
-- YETKI: yeni/yeniden olusturulan fonksiyonlarda 08'deki gibi: security definer, search_path sabit,
--   anon ve public'ten execute alinir, authenticated'a verilir (her biri icerde rolu yine denetler).
--
-- ONEMLI: Arayuz (kermesVeri.js) bu dosya calistirilmadan 5 parametreli kermes_uret'i cagiramaz;
--   once bu SQL, sonra yeni arayuz kullanilir.
-- =====================================================================================

begin;

-- 1) Deger kisiti
alter table public.kermes_tokens drop constraint kermes_tokens_denomination_chk;
alter table public.kermes_tokens
  add constraint kermes_tokens_denomination_chk check (denomination in (5, 10, 20, 50, 100));

-- 2) Uretim: eski imza silinir, yeni imza kurulur
drop function public.kermes_uret(integer, integer, integer);

create function public.kermes_uret(p5 integer, p10 integer, p20 integer, p50 integer, p100 integer)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_degerler integer[] := array[5, 10, 20, 50, 100];
  v_adetler integer[] := array[p5, p10, p20, p50, p100];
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
  if p5 is null or p10 is null or p20 is null or p50 is null or p100 is null
     or p5 < 0 or p10 < 0 or p20 < 0 or p50 < 0 or p100 < 0
     or p5 > 5000 or p10 > 5000 or p20 > 5000 or p50 > 5000 or p100 > 5000
     or p5 + p10 + p20 + p50 + p100 < 1 then
    raise exception 'Adetler 0 ile 5000 arasinda olmali ve toplam en az 1 olmali.' using errcode = '22023';
  end if;

  for v_i in 1 .. 5 loop
    v_hedef := v_adetler[v_i];
    v_eklenen := 0;
    v_tur := 0;
    while v_eklenen < v_hedef loop
      v_tur := v_tur + 1;
      if v_tur > 50 then
        raise exception 'Benzersiz kod uretilemedi (cok fazla cakisma).';
      end if;
      -- cakisan kodlar atlanir, eksik kalan sonraki turda tamamlanir
      insert into public.kermes_tokens (code, denomination)
      select public.kermes_kod_uret(), v_degerler[v_i]
      from generate_series(1, v_hedef - v_eklenen)
      on conflict (code) do nothing;
      get diagnostics v_bu_tur = row_count;
      v_eklenen := v_eklenen + v_bu_tur;
    end loop;
    v_sonuc := v_sonuc || jsonb_build_object(v_degerler[v_i]::text, v_eklenen);
  end loop;

  return jsonb_build_object('uretilen', v_sonuc, 'toplam', p5 + p10 + p20 + p50 + p100);
end
$$;

-- 3) Rapor: 5 deger satiri
create or replace function public.kermes_rapor()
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
        from (values (5), (10), (20), (50), (100)) as d(deger)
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

-- Yetkiler
revoke execute on function public.kermes_uret(integer, integer, integer, integer, integer) from public, anon;
revoke execute on function public.kermes_rapor() from public, anon;
grant execute on function public.kermes_uret(integer, integer, integer, integer, integer) to authenticated;
grant execute on function public.kermes_rapor() to authenticated;

commit;

-- =====================================================================================
-- GERI ALMA (YORUM OLARAK). Once 50/100 TL fis varsa silinmeli ya da kermes_sifirla() cagrilmali,
-- yoksa kisit geri konamaz. Eski kermes_uret ve kermes_rapor govdeleri 08_kermes_tablolari.sql icindedir.
-- =====================================================================================
-- begin;
-- delete from public.kermes_tokens where denomination in (50, 100);   -- (50/100 TL fis varsa; kayitlar kaybolur)
-- alter table public.kermes_tokens drop constraint kermes_tokens_denomination_chk;
-- alter table public.kermes_tokens
--   add constraint kermes_tokens_denomination_chk check (denomination in (5, 10, 20));
-- drop function public.kermes_uret(integer, integer, integer, integer, integer);
-- -- 08 dosyasindaki "create function public.kermes_uret(p5 integer, p10 integer, p20 integer)" bolumunu yeniden calistir
-- -- 08 dosyasindaki kermes_rapor tanimini (values (5), (10), (20)) ile yeniden calistir (create or replace)
-- revoke execute on function public.kermes_uret(integer, integer, integer) from public, anon;
-- grant execute on function public.kermes_uret(integer, integer, integer) to authenticated;
-- commit;
