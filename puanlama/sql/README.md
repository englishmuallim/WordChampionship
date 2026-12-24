# Word Championship Puanlama: SQL dosyaları

Bu klasör, puanlama modülünün veritabanında (Supabase) çalıştırılmış SQL dosyalarını **belge olarak** saklar.

## Önce bunları bil

- **SQL'i kullanıcı Supabase SQL Editor'de kendisi çalıştırır.** Dosyaları önce okuyun, sonra çalıştırın.
- Buradaki dosyaların çoğu **canlı veritabanında zaten çalıştırıldı**. Sıra numaraları çalıştırma sırasını gösterir; her dosyayı yeniden çalıştırmak gerekmez ve bazıları tekrar çalıştırılamaz (aşağıdaki tabloya bakın).
- **Bu depo herkese açıktır.** Dosyalara gerçek UID, e-posta, şifre, anahtar (`sb_secret_`, `service_role` anahtarı, `eyJ…`), gerçek öğrenci/öğretmen adı veya numarası yazmayın. Doldurulacak yerler `<<…>>` yer tutucularıyla gösterilir; bunları yalnızca SQL Editor'e yapıştırırken doldurun, dosyayı doldurulmuş hâliyle kaydetmeyin.
- Sohbetten kopyalayınca satır sonları bozulabilir. Dosyayı kod düzenleyicisinde açıp içeriğinin tamamını seçerek SQL Editor'e yapıştırın.

## Klasör haritası

```
sql/
├── kurulum/    Veritabanına kalıcı nesneler ekler (sırayla). 03a-03c yalnızca okur.
├── dogrulama/  Kurulumdan sonra çalışan kontroller (okur ya da sonunda geri alır).
├── bakim/      Personel (öğretmen) işlemleri için şablonlar; yer tutucular doldurulur.
└── testler/    Test verisi ekleme ve temizleme (yalnızca geliştirme sırasında).
```

## Dosyalar: ne işe yarar, türü, geri alma

**Tür:** *Okur* = hiçbir şey değiştirmez. *Kalıcı* = veritabanında kalıcı değişiklik yapar. *Geri alınır* = sonunda `rollback` ile kendi yaptığını geri alır.

### kurulum/ (bu sırayla)

**Geri alma komutları canlıda çalıştırılırsa uygulamayı bozabilir; yalnızca neyi geri aldığını anlayarak kullanın.**

| Dosya | Ne yapar | Tür | Geri alma |
|---|---|---|---|
| `01_hesap_yonetimi.sql` | `wc_set_scopes` (personelin kademe/şube yetkilerini tek işlemde değiştirir; yalnızca Edge Function çağırır) ve `wc_personel_adlari` (personel adlarını verir) fonksiyonlarını kurar. | Kalıcı | `drop function public.wc_set_scopes(uuid, jsonb);` `drop function public.wc_personel_adlari(uuid[]);` |
| `02_siralama_wc_ranking.sql` | Güncel `wc_ranking` fonksiyonu (`kopya_sayisi` dahil). Eski sürümü `drop function` ile silip yeniden oluşturur. | Kalıcı | **Dosyada yok.** Eski sürüm kayıtlı olmadığı için basit bir geri alma yoktur; fonksiyonu silmek Sıralama sayfasını bozar. Bu dosyayı yeniden çalıştırmak (önce siler, sonra kurar) aynı sürümü yeniden kurar. |
| `03a_on_kontrol_P1_pasif_ogrenci_dagilimi.sql` | Aktif olmayan öğrencilerin ayrılma tarihi/nedeni nasıl? | Okur | Gerekmez |
| `03b_on_kontrol_P2_guvence_kurali_kontrolu.sql` | "Aktif öğrencide ayrılma bilgisi boş olmalı" kuralı mevcut kayıtlara uyuyor mu? | Okur | Gerekmez |
| `03c_on_kontrol_P3_cakisma_kontrolu.sql` | Kurulacak adlarda zaten bir fonksiyon/tetikleyici var mı? Hiç satır dönmemeli; satır dönerse 04 çalıştırılmaz. | Okur | Gerekmez |
| `04_ogrenci_yonetimi.sql` | Kademe koruması (aktif sezonda puan kaydı olan öğrencinin kademesi değişemez), puan kaydı sayıları, toplu arşivleme / geri alma / şube değiştirme / kademe değiştirme fonksiyonları. Tek işlemdedir; hata olursa hiçbir şey değişmez. **Yeniden çalıştırılamaz:** nesneler zaten varsa hata verir (zararsızdır). | Kalıcı | `drop trigger wc_students_grade_guard_trg on public.students;` `drop function public.wc_students_grade_guard();` `drop function public.wc_ogrenci_puan_sayilari();` `drop function public.wc_ogrenci_arsivle(uuid[], date, text);` `drop function public.wc_ogrenci_geri_al(uuid[]);` `drop function public.wc_ogrenci_sube_degistir(uuid[], text);` `drop function public.wc_ogrenci_kademe_degistir(uuid[], smallint, text);` (Bu satırlar dosyada yok, README'de önerilir.) |
| `05_guvence_kurali.sql` | Aktif öğrencinin `left_at` ve `left_reason` alanlarının boş olmasını veritabanında zorunlu kılar. **Yalnızca 03b sonucunda `aktif_ama_ayrilma_bilgisi_dolu = 0` ise çalıştırın.** | Kalıcı | `alter table public.students drop constraint students_aktif_ayrilma_chk;` |
| `06_unite_sonuclari_wc_unit_results.sql` | Ünite Sonuçları sayfası için `wc_unit_results` fonksiyonu (yönetici ve öğretmen için tüm kademe, yalnızca aktif öğrenciler, seçilen üniteye kadarki girdi/kopya kayıtları). Salt okunur fonksiyondur. | Kalıcı | Dosyanın sonunda yorum olarak: `drop function public.wc_unit_results(uuid, smallint, integer);` |
| `07_odev_tablolari.sql` | **Ödev Kontrolü** için iki tablo ve güvenlikleri: `wc_odev_kontrolleri` (her satır: öğrenci, kaynak sınav, kontrol tarihi, o tarihte **toplam yazdığı kez**, o günkü **gereken** sayı, `iptal`) ve `wc_odev_duzeltmeleri` (ekstra artı ve elle düzeltme; elle düzeltmede neden zorunlu). Aynı (öğrenci, sınav, tarih) için **en son eklenen satır geçerlidir**. Satırlar **silinmez ve güncellenmez**: update/delete politikası yoktur, `authenticated` rolünden update, delete, truncate yetkileri de alınmıştır, `anon`'un hiç yetkisi yoktur. Okuma ve ekleme, puan tablosuyla aynı kuralla yapılır: `wc_exam_in_my_school(kaynak_exam_id) AND wc_can_enter_scores(student_id)` (yönetici hepsi, öğretmen yalnızca yetkili şubeler). Tetikleyici `entered_by`, `created_at`, `grade_at_entry`, `class_name_at_entry` alanlarını veritabanında doldurur (istemciden gelenleri ezer), kaynak sınavın kademesinin öğrencinin kademesiyle uyuşmasını ve tarihin İstanbul gününe göre ileri olmamasını denetler. Ekstra artı (öğrenci, sınav) başına en çok 1'dir. **Kayıt varken öğrenci ve sınav silinemez** (`ON DELETE RESTRICT`). Tek işlemdedir; hata olursa hiçbir şey kurulmaz. Bu dosya kayıtlı olmayan `wc_exam_in_my_school` ve `wc_can_enter_scores` fonksiyonlarına dayanır (aşağıdaki "Kayıtlı olmayan nesneler"). | Kalıcı | Dosyanın sonunda yorum olarak. **UYARI:** `drop table` o tablolardaki **tüm ödev kayıtlarını kalıcı olarak siler**; kayıt girildikten sonra veri kaybıdır, yalnızca kurulum hemen geri alınacaksa kullanın: `drop table public.wc_odev_duzeltmeleri;` `drop table public.wc_odev_kontrolleri;` `drop function public.wc_odev_duzeltme_guard();` `drop function public.wc_odev_kontrol_guard();` |
| `08_kermes_tablolari.sql` | **Kermes Fiş Sistemi** (geçici modül): `kermes_stands`, `kermes_tokens` (8 haneli kod = 7 rastgele hane + 1 Luhn kontrol basamağı; durum `printed` → `sold` → `redeemed`) ve `kermes_scan_log` (her okutmanın denetim kaydı; kaynak: `okuyucu` / `kamera` / `elle`) tabloları ile `kermes_yetkili`, `kermes_yonetici`, `kermes_uret`, `kermes_kodlari_getir`, `kermes_sat`, `kermes_say`, `kermes_geri_al_sat`, `kermes_geri_al_say`, `kermes_rapor`, `kermes_sifirla` fonksiyonları ve ic yardımcılar. Durum değişimi tek koşullu `UPDATE ... WHERE status = ...` ile yapılır (aynı fiş iki cihazda aynı anda okutulsa yalnızca biri başarılı olur). `kermes_tokens` ve `kermes_scan_log` için RLS açıktır ve **hiçbir politika yoktur**: kimse (yönetici dahil) tabloyu doğrudan okuyamaz; kod listesini yalnızca yönetici `kermes_kodlari_getir` ile alır, öğretmen yalnızca okutma fonksiyonlarını ve `kermes_rapor`'u çağırabilir. Geri alma: öğretmen yalnızca kendi işlemini ve 10 dakika içinde, yönetici herkesinkini her zaman. `kermes_sifirla()` yalnızca yöneticidir ve **tüm fiş ve okutma kayıtlarını kalıcı olarak siler** (stand listesine dokunmaz). `anon`'un hiçbir yetkisi yoktur. Tek işlemdedir; hata olursa hiçbir şey kurulmaz. **Yeniden çalıştırılamaz.** Yalnızca `wc_staff` tablosunu okur ve `auth.uid()` kullanır; mevcut hiçbir nesneye dokunmaz. | Kalıcı | Dosyanın sonunda yorum olarak. **UYARI:** `drop table` tüm kermes fiş ve okutma kayıtlarını siler; kayıt girildikten sonra veri kaybıdır. Yalnızca verileri temizlemek istiyorsan tabloları silme, `select public.kermes_sifirla();` kullan (yönetici oturumu gerekir; arayüzden "SIFIRLA" onayıyla yapılacak). |
| `09_kermes_50_100.sql` | **Kermes: 50 ₺ ve 100 ₺ fişler.** `08`'den sonra çalışır, `08` dosyasına dokunmaz. (1) `kermes_tokens_denomination_chk` kısıtını `5, 10, 20, 50, 100` olarak yeniden kurar (mevcut satırlar geçerli kalır). (2) Eski 3 parametreli `kermes_uret(integer, integer, integer)` fonksiyonunu **siler**, yerine `kermes_uret(p5, p10, p20, p50, p100)` kurar (varsayılan değer yok; yalnızca yönetici, her değer 0..5000, toplam en az 1, her çağrı EK fiş üretir). (3) `kermes_rapor` değer listesini 5 satıra çıkarır (5, 10, 20, 50, 100). Yeni/yeniden oluşturulan fonksiyonlarda `security definer`, sabit `search_path`, `anon`/`public` execute yetkisi alınır, `authenticated`'a verilir. Mevcut fişlere, kayıtlara ve diğer fonksiyonlara dokunmaz. Tek işlemdedir. **Yeniden çalıştırılamaz.** **Arayüz (5 parametreli `kermes_uret` çağrısı) bu dosya çalıştırılmadan çalışmaz.** | Kalıcı | Dosyanın sonunda yorum olarak (50/100 ₺ fiş varsa önce silinmeli; eski fonksiyon gövdeleri `08` dosyasındadır). |
| `10_yarisma_sonuclari.sql` | **Yarışma Sonuçları (tören sahnesi)**: `wc_sonuc_isimler` (3 yarışma × 3 derece) ve `wc_sonuc_ayar` (kurum yazısı, adım, sürüm, canlı bayrağı) tabloları; RLS açık, **politika yok**, `anon`/`authenticated` için tablo yetkisi yok. `/reji` sayfası yönetici fonksiyonlarını (`wc_sonuc_oku`, `wc_sonuc_isim_yaz`, `wc_sonuc_kurum_yaz`, `wc_sonuc_adim_git`, `wc_sonuc_temizle`; hepsi yalnızca yönetici) kullanır. `/sahne` sayfası (giriş yok) **yalnızca** `wc_sahne_durum()` çağırabilir: fonksiyon adıma göre yalnızca ekranda görünmesi gerekeni döndürür (açıklanmamış isimler sahneye hiç gitmez). Mevcut hiçbir nesneye dokunmaz. Tek işlemdedir. **Yeniden çalıştırılamaz.** Arayüz bu dosya çalıştırılmadan çalışmaz. | Kalıcı | Dosyanın sonunda yorum olarak. **UYARI:** tabloları silmek girilen isimleri siler. |
| `11_tek_yarisma.sql` | **Tek yarışmalık tören akışı** (`10`'dan sonra; `10`'a dokunmaz): `wc_sonuc_ayar`'a `vurgulu_baslik` (varsayılan Genç Sada), `yarisma_adi`, `alt_satir` (varsayılan Gaziantep İl Finali) ve `koordinator_okul` (boş ya da 1..3; okulun adı ve logosu uygulama kodundadır) sütunları eklenir. Akış 5 adıma iner (−1 bekleme, 0 başlık, 1 = 3., 2 = 2., 3 = 1., 4 = kürsü). Eski `wc_sonuc_isim_yaz` (4 parametreli), `wc_sonuc_kurum_yaz` ve `wc_sonuc_temizle` **silinir**; yerlerine `wc_sonuc_isim_yaz(derece, isim, okul)`, `wc_sonuc_basliklar_yaz` (4. parametre: koordinatör okul) ve `wc_sonuc_yeni_yarisma` (yarışma adı, koordinatör okul seçimi ve tüm isimleri siler; vurgulu başlık ve alt satır kalır) kurulur. `wc_sonuc_oku`, `wc_sonuc_adim_git` ve `wc_sahne_durum` yenilenir (anon yine yalnızca `wc_sahne_durum`). Sahneyi bekleme ekranına alır; mevcut isimleri silmez. Tek işlemdedir. **Yeniden çalıştırılamaz.** Arayüz bu dosya çalıştırılmadan çalışmaz. | Kalıcı | Dosyanın sonunda not var (eski gövdeler `10` dosyasındadır). |
| `12_yarismaci_listesi.sql` | **Yarışmacı listesi ve "okuyan yarışmacı" ekranı** (`10` ve `11`'den sonra): `wc_sonuc_yarismacilar` tablosu (RLS açık, doğrudan yetki yok) ve `wc_sonuc_ayar`'a `hafiz_unvani`, `okuyan_isim`, `okuyan_okul` eklenir. Yeni yönetici fonksiyonları: `wc_sonuc_liste_oku`, `wc_sonuc_liste_yaz`, `wc_sonuc_yarismaci_getir`, `wc_sonuc_hafiz_yaz`. `wc_sahne_durum` (okuma ekranı: sahneye yalnızca `ad` gider; okul, liste ve diğer isimler gitmez), `wc_sonuc_oku`, `wc_sonuc_adim_git` ve `wc_sonuc_yeni_yarisma` aynı imzayla yenilenir. **Yalnızca ekleme yapar: yayındaki sürüm bozulmaz** (eski sahne, okuma ekranını bekleme ekranı gibi gösterir). Tek işlemdedir; yeniden çalıştırılabilir. | Kalıcı | Dosyanın sonunda not var. |
| `13_hafiz_unvani_kutuya_bagli.sql` | **"Hafız" unvanını yalnızca kutu belirler** (`12`'den sonra): `wc_sahne_durum` sahneye giden tüm adları (okuma, 3., 2., 1., kürsü) "Hafız unvanı ekle" kutusuna göre düzenler: kutu kapalıysa adın başındaki "Hafız" atılır, açıksa tek "Hafız" eklenir. Kayıtlı isimler değişmez. Küçük yardımcı fonksiyon `wc_ad_unvan` eklenir (kimseye açık değil). Aynı imza, `create or replace`; yeniden çalıştırılabilir. | Kalıcı | Dosyanın sonunda not var. |

### dogrulama/

| Dosya | Ne yapar | Tür |
|---|---|---|
| `D1_nesneler_ve_izinler.sql` | 04'ten sonra: fonksiyonlar var mı, `anon`ın izni yok mu, `search_path` sabit mi? | Okur |
| `D2_davranis_raporu.sql` | 04'ten sonra: geçici test verisiyle senaryoları dener, tablo olarak raporlar, **sonunda her şeyi geri alır**. Sonunda editörde bir **hata mesajı** görünmesi normaldir ("RAPORDUR: N / N GEÇTİ"). **Çalıştırmadan önce** dosyadaki `<<YONETICI_KULLANICI_ADI>>` yer tutucularını yönetici hesabının kullanıcı adıyla değiştirin (bkz. aşağıdaki not). | Geri alınır |
| `D3_sube_degisimi_puan_kaydi_kaniti.sql` | Şube değişince puan kaydındaki eski şubenin değişmediğini gösterir (test öğrencisi 99003 için). | Okur |
| `D4_arsiv_durumu_kontrolu.sql` | Test öğrencilerinin aktiflik, ayrılma tarihi ve nedeni. | Okur |
| `D5_odev_dogrulama.sql` | `kurulum/07_odev_tablolari.sql`'den sonra: 53 senaryolu rapor (anon ve authenticated yetkileri, RLS, politikalar, tetikleyicinin sahte alanları ezmesi, tarih ve kısıt kuralları, update/delete/truncate'in reddi, kayıtlı öğrenci ve sınavın silinememesi, **öğretmenin yetkili şubeye yazabilip yetkisiz şubeye yazamaması**). Geçici ZZ- test verisiyle çalışır ve **sonunda her şeyi geri alır**; D2 gibi sonda "RAPORDUR: N / N GEÇTİ" hata mesajı görünmesi normaldir. **Çalıştırmadan önce iki yer tutucu doldurulur:** `<<YONETICI_KULLANICI_ADI>>` (yönetici hesabının kullanıcı adı; dosyadaki tüm geçtiği yerler) ve `<<OGRETMEN_UID>>` (aktif bir öğretmenin User UID'si). **Bu öğretmenin `wc_staff_scopes`'ta tek şubeli bir yetkisi olmalıdır** (örneğin 7-A) ve aynı kademede ayrıca kademenin tümü için bir yetkisi olmamalıdır; aksi hâlde dosya açık bir hata mesajıyla durur ve hiçbir şey değişmez. Öğretmenin hiçbir kaydı değişmez, yalnızca onun gibi giriş yapmış gibi sınanır. | Geri alınır |
| `D6_kermes_dogrulama.sql` | `kurulum/08_kermes_tablolari.sql` ve `kurulum/09_kermes_50_100.sql`'den sonra (09 sonrası 5 parametreli `kermes_uret` ve 5 satırlı rapor beklenir): 124 senaryolu rapor (anon yetkisizliği, öğretmenin kod listesini ve tabloyu çekememesi, Luhn ve kod biçimi, **aynı fişin ikinci kasada satılamaması (atomiklik)**, satılmamış fişin sayımda şüpheli çıkıp durumunun değişmemesi, geçersiz kontrol basamağı, üç okutma kaynağının kayda yazılması ve geçersiz kaynağın reddi, geri alma kuralları (öğretmen: kendi işlemi ve 10 dk; yönetici: hepsi), rapor, stand yetkileri, `kermes_sifirla`'nın yalnızca yöneticiye açık olması). Geçici test fişleri ve `ZZ-` test standlarıyla çalışır ve **sonunda her şeyi geri alır**; sonda "RAPORDUR: N / N GEÇTİ" hata mesajı görünmesi normaldir. **Çalıştırmadan önce üç yer tutucu doldurulur:** `<<YONETICI_KULLANICI_ADI>>`, `<<OGRETMEN1_UID>>` ve `<<OGRETMEN2_UID>>` (iki farklı aktif öğretmen). Son senaryo işlem içinde tüm kermes kayıtlarını siler ve rollback ile geri getirir; **kermes sırasında (kasalar çalışırken) çalıştırma**. Tek oturumda çalıştığı için gerçek paralelliği değil, ikinci isteğin reddini sınar; paralellik güvencesi PostgreSQL satır kilidinden gelir. | Geri alınır |
| `D7_kermes_50_100_dogrulama.sql` | `kurulum/09_kermes_50_100.sql`'den sonra: 40 senaryolu rapor (50/100 ₺ fişin eklenebilmesi, 7/200 ₺'nin reddi, 5 parametreli `kermes_uret`'in çalışması ve eski 3 parametreli sürümün artık olmaması, öğretmen ve `anon`'un `kermes_uret`'i çağıramaması, 50/100 ₺ fişlerin satış/sayım/geri alma akışı ve rapor toplamları, rapor `degerler` dizisinin 5 satırı). Geçici sabit kodlu test fişleri ve `ZZ-` test standıyla çalışır, **sonunda her şeyi geri alır**; sonda "RAPORDUR: N / N GEÇTİ" hata mesajı görünmesi normaldir. D6 ile aynı **üç yer tutucu** doldurulur: `<<YONETICI_KULLANICI_ADI>>`, `<<OGRETMEN1_UID>>`, `<<OGRETMEN2_UID>>`. | Geri alınır |
| `D8_yarisma_sonuclari_dogrulama.sql` | `kurulum/10_yarisma_sonuclari.sql`, `11_tek_yarisma.sql` ve `12_yarismaci_listesi.sql`'den sonra: 93 senaryolu rapor (anon'un yalnızca `wc_sahne_durum`'u çalıştırabilmesi, tablolara hiç yetkisi olmaması, eski fonksiyonların kalkmış olması, öğretmen ve personel olmayanın reji işlemlerini yapamaması, her adımda sahneye yalnızca görünmesi gereken ismin gitmesi, `canlı` bayrağı, sürüm sayacı, geçersiz adımda hata vermemesi, girdi doğrulamaları, başlık metinleri, "Yeni yarışma", yarışmacı listesi ve okuma ekranı: yalnızca adın sahneye gitmesi, Hafız unvanı, liste doğrulamaları; Hafız unvanının yalnızca kutuya bağlı olması). `ZZ-` test verisiyle çalışır, **sonunda her şeyi geri alır**; sonda "RAPORDUR: N / N GEÇTİ" hata mesajı görünmesi normaldir. İki yer tutucu doldurulur: `<<YONETICI_KULLANICI_ADI>>`, `<<OGRETMEN1_UID>>`. | Geri alınır |

**`wc_unit_results` için not:** SQL Editor `wc_is_staff()` için false döndürdüğünden, fonksiyonu editörden çağırırsanız boş sonuç dönmesi normaldir. Gerçek doğrulama sayfadan yapılır (yönetici ve öğretmen hesabıyla).

### bakim/ (personel işlemleri)

Hepsinde `<<UID>>` gibi yer tutucular vardır. Önce Supabase panelinde **Authentication > Users**'da hesabı açın ve hesabın *User UID* değerini kopyalayın. Yer tutucuları dosyada değil, SQL Editor'e yapıştırdığınız kopyada doldurun.

| Dosya | Ne yapar | Tür | Yer tutucular |
|---|---|---|---|
| `01_ogretmen_ekle.sql` | Yeni öğretmen için `wc_staff` kaydı ekler (okul, okul kodundan bulunur). | Kalıcı | `<<UID>>`, `<<AD SOYAD>>`, `<<kullanici_adi>>` |
| `02_yetki_ver.sql` | Öğretmenin kademe/şube yetkilerini değiştirir: eski yetkilerin **tümü silinir**, yazdıklarınız eklenir (tek işlem). **Çalıştırmadan önce `03_kontrol_listesi.sql` ile mevcut yetkileri not edin.** | Kalıcı | `<<UID>>` ve yetki listesi |
| `03_kontrol_listesi.sql` | Tüm personel, rolleri, durumları ve yetkileri. | Okur | Yok |
| `04_pasiflestir.sql` | Öğretmen hesabını pasifleştirir (yönetici hesabı bu komutla kapanmaz). Geri alma: `05_yeniden_etkinlestir.sql`. | Kalıcı | `<<UID>>` |
| `05_yeniden_etkinlestir.sql` | Pasif hesabı yeniden etkinleştirir. Geri alma: `04_pasiflestir.sql`. | Kalıcı | `<<UID>>` |
| `06_pasif_kanit_testi.sql` | Pasif bir öğretmenin hiçbir veriyi göremediğini kanıtlar; sonunda geri alır. | Geri alınır | `<<UID>>` (iki yerde, ikisine aynı) |

`04_pasiflestir.sql` ve `05_yeniden_etkinlestir.sql` birbirinin geri alma komutudur.

### testler/ (yalnızca geliştirme; gerçek öğrenciler varken dikkat)

**`01_ogrenci_test_verisi.sql` canlı veritabanına test öğrencisi ve 99. ünite sınavı ekler; sıralama ve Ünite Sonuçları'nda görünür. Gerçek sınav günlerinde ve öğretmenler puan girerken çalıştırmayın.**

| Dosya | Ne yapar | Tür |
|---|---|---|
| `01_ogrenci_test_verisi.sql` | 5 test öğrencisi (numara 99001-99005, adı "TEST…", 8. kademe, şube T), 8. kademe 99. ünite geçici sınavı ve 99003 için 1 puan kaydı ekler. **Canlı veritabanında çalışır:** 99. ünite sınavı ve test öğrencileri sıralama ve Ünite Sonuçları ekranlarında görünür; işiniz bitince temizleyin. | Kalıcı |
| `02_ogrenci_test_temizlik.sql` | Yukarıdaki test verisini siler: yalnızca numarası 99001-99005 ve adı TEST ile başlayan öğrencileri, 8. kademe 99. ünite sınavını ve ilgili puanları. Önce kontrol sorguları (A) çalışır; silme (B) ayrı bölümdür. Dosya gerçek öğrenci olup olmadığını kontrol eder, yine de **A bölümündeki sonuçları okuyup** silmeye öyle geçin. **Ödev kaydı olan bir test öğrencisini silemez:** `kurulum/07`'deki `ON DELETE RESTRICT` yüzünden silme "foreign key" hatasıyla durur (puan kaydı olan öğrenci gibi). Test öğrencisine ödev kaydı girdiyseniz önce o kayıtlar SQL Editor'den (tablo sahibi olarak) silinmelidir; uygulama üzerinden silinemezler. | Kalıcı (silme) |

## Dosya adları

Dosyaların **içerikleri** Masaüstündeki özgün sürümleriyle bire bir aynıdır (tek istisna aşağıdadır). Yalnızca dosya adları sıra numarasıyla yeniden adlandırıldı:

| Bu klasördeki ad | Özgün ad |
|---|---|
| `kurulum/01_hesap_yonetimi.sql` | `wc_hesap_yonetimi.sql` |
| `kurulum/02_siralama_wc_ranking.sql` | `wc_ranking_kopya.sql` |
| `kurulum/03a_…P1…` / `03b_…P2…` / `03c_…P3…` | `P1_…` / `P2_…` / `P3_…` |
| `kurulum/04_ogrenci_yonetimi.sql` | `01_ogrenci_yonetimi.sql` |
| `kurulum/05_guvence_kurali.sql` | `02_guvence_kurali.sql` |
| `kurulum/06_unite_sonuclari_wc_unit_results.sql` | `wc_unit_results.sql` |
| `dogrulama/D1…D4` | aynı adlar |
| `bakim/01…06` | `wc_sql_sablonlari/01…06` |
| `kurulum/07_odev_tablolari.sql` | `wc_odev_tablolari.sql` (Masaüstünde yeni yazıldı) |
| `dogrulama/D5_odev_dogrulama.sql` | `wc_odev_dogrulama.sql` (Masaüstünde yeni yazıldı; yer tutuculu) |
| `testler/01_ogrenci_test_verisi.sql` | `wc_ogrenci_test_verisi.sql` |
| `testler/02_ogrenci_test_temizlik.sql` | `wc_ogrenci_test_temizlik.sql` |

Not: bazı dosyalardaki "bana göster" gibi ifadeler, dosyalar hazırlanırken yazılmış notlardır; sonucu proje yöneticisine gösterin anlamına gelir.

### Tek içerik değişikliği: `dogrulama/D2_davranis_raporu.sql`

Özgün dosyada yönetici kullanıcı adı doğrudan yazılıydı (üç satır: bir açıklama, bir koşul, bir hata mesajı). Depo herkese açık olduğu için bu yerlerdeki kullanıcı adı `<<YONETICI_KULLANICI_ADI>>` yer tutucusuyla değiştirildi. **D2'yi çalıştırmadan önce bu yer tutucuyu yönetici hesabının kullanıcı adıyla doldurun.** Doldurmazsanız dosya "YÖNETİCİ KAYDI BULUNAMADI" hatasıyla durur ve hiçbir şey değişmez. Dosyanın geri kalanı özgün sürümle aynıdır.

`dogrulama/D5_odev_dogrulama.sql` ise Masaüstünde baştan yer tutuculu yazıldığı için bir "değişiklik" değildir; onda da `<<YONETICI_KULLANICI_ADI>>` ve `<<OGRETMEN_UID>>` çalıştırmadan önce doldurulur.

## Kayıtlı olmayan nesneler

Aşağıdakilerin SQL'i bu depoda **yoktur** (Masaüstündeki dosyalarda da bulunmuyordu). Bunlar Supabase'de zaten kurulu ve çalışıyor, ancak kaynak metinleri kayıtlı değil. Bu klasördeki dosyalar tek başına sıfırdan bir veritabanı kurmaya **yetmez**; yalnızca sonradan eklenenleri belgeler.

- **İlk şema:** `schools`, `students`, `wc_staff`, `wc_staff_scopes`, `wc_seasons`, `wc_exams`, `wc_exam_scores` tabloları, sütunları, kısıtları ve indeksleri; eski final uygulamasının tabloları. Puan kaydında "puan girildiği andaki şube" bilgisinin tutulduğu sütun da bunlardandır.
- **RLS (satır düzeyi güvenlik) politikaları:** hangi rolün hangi tabloyu okuyup yazabildiği (örneğin öğretmenin yalnızca yetkili şubelerin ham puanını okuması).
- **Yardımcı fonksiyonlar:** `wc_is_staff`, `wc_is_admin`, `wc_my_school_id`, `wc_season_in_my_school`, `wc_exam_in_my_school`, `wc_can_enter_scores`, `wc_scope_allows` ve varsa diğerleri. Buradaki fonksiyonlar bunları çağırır; özellikle `kurulum/07` yeni tablolarının güvenliği için `wc_exam_in_my_school` ve `wc_can_enter_scores`'a dayanır.
- **Diğer tetikleyiciler** (kademe koruması ve ödev tabloları hariç; onlar `kurulum/04` ve `kurulum/07`'de). Örneğin `wc_exam_scores_guard` (puan kaydında `entered_by`, `created_at`, `grade_at_entry`, `class_name_at_entry` alanlarını dolduran tetikleyici) kayıtlı değildir.
- **Edge Function** kaynak kodu (personel hesabı oluşturma ve yetki yönetimi için `wc_set_scopes`'u çağıran fonksiyon).

Bunları kayıt altına almak için Supabase CLI ile şema dökümü (`supabase db dump`) alınabilir; bu henüz yapılmadı.
