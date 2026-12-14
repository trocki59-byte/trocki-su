# Troçki Su

Su dağıtım şirketinin **kendi satış ve dağıtım programı**. Her şirkete ayrı kurulur; müşterileri, kullanıcıları ve veritabanı bağımsızdır. Ortak şirket seçme ekranı veya ortak müşteri havuzu yoktur.

## İş akışı

1. Yönetici şirket adını, telefonunu, adresini ve hizmet bölgelerini tanımlar.
2. Su markaları, ürünler, fiyatlar, stoklar, müşteri kartları ve personel hesapları eklenir.
3. Şirket çalışanı Telefon veya WhatsApp kaynağını seçip kayıtlı müşteriye sipariş girer.
4. Sipariş hazırlanır ve bir dağıtıcıya atanır.
5. Dağıtıcı kendi hesabıyla yalnızca kendisine atanan siparişleri görür; Dağıtımda ve Teslim edildi olarak günceller.

WhatsApp siparişleri elle kaydedilir; WhatsApp hesabına otomatik erişim veya mesaj gönderimi yoktur. Müşteri mağazası, çevrimiçi tahsilat ve veresiye muhasebesi bu sürümde yoktur.

## Giriş ve roller

İlk yönetici kullanıcı adı `yonetici`; ilk kurulum parolası sunucudaki `ADMIN_KEY` sırrıdır. Dört haneli giriş istenirse yalnızca sunucu ortamındaki gizli `ROOT_LOGIN_PIN` tanımlanır. Bu durumda eski kurulum parolası ve doğrudan yönetici anahtarıyla API girişi kapanır; kısa parola sadece oturum açmak için geçerlidir ve tüm IP’ler için toplam beş hatalı denemeden sonra 15 dakikalık bekleme uygulanır. Gizli değerler kaynak kodda bulunmaz. Yönetici yeni yönetici, satış personeli ve dağıtıcı hesapları açabilir. Personel parolaları PBKDF2 ile özetlenir. Oturum anahtarlarının yalnızca SHA-256 özeti sunucuda saklanır, oturum 12 saatte sona erer. Hesap pasife alındığında veya parolası/yetkisi değiştiğinde oturumları iptal edilir.

## Bağımsız şirket kurulumu

Her şirkete yeni API/Worker projesi, yeni `DB` D1 veritabanı, yeni `ADMIN_KEY` ve ayrı istemci yayını gerekir. `deployment.json` yalnızca o şirketin API adresini içerir. Aynı API adresini farklı şirketler için tekrar kullanmayın. Şirketler kendi marka ve ürünlerini ekler; örnek ürün/fiyat/müşteri otomatik oluşturulmaz.

## Çalıştırma ve doğrulama

Node.js 24 ile, bağımlılık kurulumu gerekmeden:

```sh
node --test scripts/test.mjs
node scripts/preview.mjs
node scripts/build.mjs
node scripts/build-pages.mjs
```

Yerel önizleme: `http://127.0.0.1:4173`, kullanıcı `yonetici`, parola `local-admin-test`. Yerel veriler bellektedir; süreç kapandığında silinir. Yayındaki sürüm kalıcı D1 kullanır. `drizzle/` şeması yeni kurulum sırasında uygulanır. Eski uygulama veritabanına uygulanmamalıdır.

GitHub Pages yalnızca istemciyi yayınlar; tüm şirket verileri yetki denetimli API üzerinden işlenir. `main` gönderimlerinde test ve Pages yayını çalışır. Sunucu yayını ayrıca yapılır. Şirket kayıtları ve parolalar GitHub'a konulmaz. Mevcut `.openai/hosting.json` bu kurulumun projesine aittir.

Sipariş fiyatları sunucuda hesaplanır; stok ve sipariş tek SQL işleminde kaydedilir. Tekrarlanan istekler ikinci sipariş oluşturmaz. Ürün/sipariş güncellemeleri sürüm denetimi kullanır. Sipariş, satış anındaki müşteri/adres/ürün/fiyat bilgilerini saklar. Günlük toplamlar liste sınırından bağımsız SQL ile hesaplanır.
