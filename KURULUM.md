# ferhatb.com — Kurulum Rehberi

Site artık bir **Node.js (Express)** uygulaması. Sitedeki tüm yazılar, deneyimler, eğitimler, sertifikalar, projeler, CV, varsayılan tema ve Discord ID **/admin** adresindeki yönetim panelinden düzenlenir. Veriler cPanel'deki **MySQL** veritabanında tutulur. MySQL bağlanana kadar `data/content.json` dosyası kullanılır.

## Klasör yapısı

```
app.js               → sunucunun başlangıç dosyası (cPanel bunu çalıştırır)
package.json         → bağımlılıklar ve komutlar
.env                 → GİZLİ ayarlar (oturum anahtarı, veritabanı şifresi) — kimseyle paylaşma
.env.example         → .env'nin boş örneği
server/              → sunucu kodu (giriş, veri deposu, sayfa üretimi)
server/defaults.json → ilk kurulumdaki içerik ("Varsayılana döndür" buraya döner)
server/views/index.html → sitenin şablonu ({{...}} alanları panelden dolar)
public/              → herkese açık dosyalar (css, js, görseller, hata sayfaları, panel)
public/admin/        → yönetim paneli arayüzü
public/uploads/      → panelden yüklediğin görseller ve PDF'ler
scripts/             → yardımcı komutlar (MySQL kurulumu, yedek aktarma, medya taşıma)
data/content.json    → verilerin yerel kopyası / yedeği
deploy/              → cPanel için yardımcı dosyalar
```

---

## 1) Bilgisayarında çalıştırma (localhost)

Bunu bir kez yapman yeterli. Sonrasında her seferinde yalnızca 3. adımı tekrarlarsın.

1. **Node.js kur:** https://nodejs.org adresinden **LTS** sürümünü indir ve kur. Kontrol için terminalde şunu çalıştır:
   ```
   node -v
   ```
2. **Bağımlılıkları kur:** VS Code'da proje klasörünü aç. `Terminal > New Terminal` menüsünden bir terminal aç ve şunu çalıştır:
   ```
   npm install
   ```
3. **Sunucuyu başlat:**
   ```
   npm run dev
   ```
   Terminalde şunu görürsün:
   ```
   ferhatb.com çalışıyor → http://localhost:3000
   Yönetim paneli       → http://localhost:3000/admin
   ```
4. Tarayıcıda **http://localhost:3000** siteyi, **http://localhost:3000/admin** paneli açar. Panelde **Google ile giriş yap** düğmesini kullan.
5. Durdurmak için terminalde **Ctrl + C** tuşlarına bas.

`npm run dev` modunda kod dosyalarını değiştirince sunucu kendini yeniden başlatır. Paneldeki değişiklikler için yeniden başlatmaya gerek yoktur; "Kaydet"e basınca anında yansır.

> Artık `index.html` dosyasını çift tıklayarak açma. Site yalnızca `npm run dev` ile, `localhost:3000` üzerinden doğru çalışır.

---

## 2) MySQL'i bağlama

1. cPanel > **MySQL Databases** sayfasında bir veritabanı ve kullanıcı oluştur, kullanıcıyı veritabanına **ALL PRIVILEGES** ile ekle.
2. `.env` dosyasında `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` ve `DB_PASSWORD` alanlarını doldur. **Sunucuda `DB_HOST=localhost`** olmalı. Kendi bilgisayarından bağlanacaksan sunucunun IP adresini yaz ve cPanel > **Remote MySQL** sayfasında kendi IP'ne izin ver.
3. Tabloları oluştur ve eksik içeriği yükle (var olan veriye dokunmaz):
   ```
   npm run setup:mysql
   ```
4. Sunucuyu yeniden başlat. Panelin "Genel Bakış" sayfasında **"MySQL bağlı"** yazmalı.

Tablolar: `content` (içerik, sayaç, skorlar, CV kodları, yöneticiler), `media` ve `media_chunks` (görseller, PDF'ler). Panelden yüklenen dosyalar veritabanına kaydedilir ve sitede `/media/...` adresinden görünür.

MySQL geçici olarak erişilemez olursa site kapanmaz; son başarılı veriyi (`data/content.json`) kullanır.

**Tam yedek:** cPanel > phpMyAdmin > veritabanı > **Export**. Bu dosya içerik ve görsellerin tamamını içerir.

---

## 3) cPanel'e yükleme (sıfırdan)

Hazır paket: `deploy/ferhatb-cpanel.zip`. İçinde `.env` (şifreler dahil) olduğu için kimseyle paylaşma.

1. **Eski kurulumu temizle.** cPanel > **Setup Node.js App** sayfasında eski uygulama varsa **Delete** (ya da **Stop**) et. File Manager'da ana dizindeki eski `ferhatb` klasörünü sil. `public_html` içinden `.well-known`, `cgi-bin` ve `.htaccess` **dışındaki** her şeyi sil (eski statik site).
2. **Yükle.** File Manager'da ana dizinde (`public_html`'in **dışında**) `ferhatb` adında yeni bir klasör aç. `ferhatb-cpanel.zip` dosyasını oraya yükle, **Extract** et, ZIP'i sil. Sonuç `/home/KULLANICI/ferhatb/app.js` olmalı (alt klasörde değil).
3. **Node.js uygulamasını oluştur.** **Setup Node.js App** > **Create Application**:
   - **Node.js version:** listedeki en yeni sürüm (en az 18)
   - **Application mode:** Production
   - **Application root:** `ferhatb`
   - **Application URL:** `ferhatb.com`
   - **Application startup file:** `app.js`

   **Create**'e bas. Sonra **Environment variables** bölümüne `NODE_ENV` = `production` ekle.
4. **Bağımlılıkları kur.** **Run NPM Install**, ardından **Restart**.
5. **HTTPS yönlendirmesi.** `deploy/public_html.htaccess` içindeki bloğu `public_html/.htaccess` dosyasının **en üstüne** yapıştır (Passenger satırlarına dokunma). **SSL/TLS Status** sayfasında alan adının SSL'i aktif olmalı; değilse **Run AutoSSL**.
6. **Kontrol et.** https://ferhatb.com ve https://ferhatb.com/admin. Panelde "Genel Bakış" sayfasında **"MySQL bağlı"** yazmalı.

Veriler ve görseller MySQL'de olduğu için uygulama klasörü sıfırdan kurulduğunda içerik kaybolmaz. Veritabanını silme. `.env` ve `data/spotify-tokens.json` dosyalarını ayrıca yedekle.

**Güncelleme yaparken:** Değişen dosyaları File Manager ile üzerine yükle ve **Restart** de. İçerik değişiklikleri için bunu yapmana gerek yok, onları panelden yaparsın. Panelden yüklenen görseller MySQL'de durduğu için dosya yüklerken görsel klasörlerini korumana da gerek yok.

---

## Sık kullanılan işler

**Panel yöneticilerini değiştirmek:** Kurucu Google hesabıyla giriş yap, ardından Panel > Yöneticiler sayfasından izin verilen e-posta adreslerini ekle veya kaldır.

**Yedek almak:** Panel > Genel Bakış > **Yedek indir** düğmesi tüm içeriği tek bir JSON dosyası olarak indirir.

**Panele yeni bir alan eklemek:** `public/admin/pages.js` dosyasında ilgili sayfanın `fields` listesine bir satır ekle. Sonra o alanı `server/views/index.html` içinde `{{bolum.alan}}` olarak, ya da `public/js/main.js` içinde `profileData` üzerinden kullan.

---

## Spotify fallback kurulumu

1. Spotify Developer Dashboard'daki uygulamanın Redirect URI alanına `https://ferhatb.com/api/spotify/callback` ekle.
2. Sunucu `.env` dosyasında `SPOTIFY_CLIENT_SECRET` değerini doldur. `SPOTIFY_CLIENT_ID` ve `SPOTIFY_REDIRECT_URI` değerlerinin `.env.example` ile aynı olduğunu doğrula.
3. Uygulamayı yeniden başlat, yönetici panelinde oturum aç ve bir kez `https://ferhatb.com/api/spotify/login` adresini ziyaret et.

Yetkilendirmeden sonra refresh token `data/spotify-tokens.json` içinde yalnızca sunucu tarafında saklanır. Bu dosya `.gitignore` kapsamındaki `data/` klasöründe kalır; silinirse tek seferlik yetkilendirme tekrarlanmalıdır.

---

## Google yönetici girişi

Google Cloud Console'daki Web application OAuth istemcisine şu callback adreslerini ekle:

- `https://ferhatb.com/api/auth/google/callback`
- `http://localhost:3000/api/auth/google/callback`

Panelde parola girişi yoktur. `GOOGLE_FOUNDER_EMAIL` kurucu hesaptır ve kaldırılamaz. Kurucu giriş yaptıktan sonra **Yöneticiler** sayfasından başka Google hesaplarına erişim verebilir veya erişimlerini kaldırabilir.
