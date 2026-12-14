# Troçki Su uygulama planı — 14 Aralık 2026

Onaylı kapsam: Her şirkete ayrı kurulum, veritabanı ve kullanıcılar. Şirket tanımı; çalışan ve dağıtıcı hesapları; müşteri telefon/adres kayıtları; marka, ürün, fiyat ve stok; elle Telefon/WhatsApp siparişi; dağıtıcı atama ve teslimat takibi. Müşteri mağazası yerine şirket içi satış/dağıtım paneli. Marka veya şirket adı önceden doldurulmaz.

Mimari: Mevcut bağımlılıksız Worker/D1 yaklaşımıyla ayrı bir proje, GitHub Pages istemcisi ve şirkete özel API. Diğer kurulumun verileri korunur. Her yeni kurulum ayrı backend, DB, yönetici sırrı ve istemci API adresi gerektirir. Ortak şirket seçici ve ortak müşteri havuzu yoktur.

- [ ] SQL ve API sözleşmesi: şirket/çalışan/müşteri/marka/ürün/sipariş tabloları; roller ve sunucu oturumları.
- [ ] Testler: giriş, şirket tanımı, müşteri/ürün CRUD, fiyat/stok hesaplama, aynı siparişin tekrarı, yalnızca atanan dağıtıcı erişimi, stok yarışları.
- [ ] Mobil uyumlu şirket paneli, hızlı sipariş girişi, dağıtıcı ekranı, karanlık/açık tema.
- [ ] GitHub Pages ve kalıcı sunucu yayını, uçtan uca tarayıcı kontrolü.

Dosyalar: worker/index.js API; worker/ui.js ekranlar; drizzle/0000_init.sql şema; scripts/test.mjs gerçek SQLite ile API kontrolleri; scripts/build.mjs Worker birleştirme; scripts/build-pages.mjs statik istemci; scripts/preview.mjs yerel test sunucusu.

Güvenlik: İlk yönetici sırrı yalnızca sunucu ortamında. Personel parolaları PBKDF2 ile özetlenir. Rastgele oturumlar sunucuda SHA-256 özetiyle, süreli saklanır. Rol ve dağıtıcı sahipliği her istekte sunucuda kontrol edilir. Şirket kayıtları anonim ziyaretçiye kapalıdır. Deneme verisi otomatik eklenmez.

Tercihler: WhatsApp bir sipariş kaynağıdır; mesajlara otomatik erişim ve mesaj gönderimi yoktur. Muhasebe, veresiye ve çevrimiçi tahsilat kapsam dışıdır. Tamamlanan siparişler müşteri/ürün sonradan değişse de satış anındaki adı/adresi/fiyatı saklar.
