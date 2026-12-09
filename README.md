# TROÇKİ SU

Su satıcıları için mobil uyumlu sipariş, şirket yönetimi ve dağıtım uygulaması.

[Uygulamayı aç](https://ugur-su-siparis.trocki59.chatgpt.site/) · [Şirket paneli](https://ugur-su-siparis.trocki59.chatgpt.site/#admin) · [Dağıtıcı ekranı](https://ugur-su-siparis.trocki59.chatgpt.site/#driver)

## Özellikler

- Müşteri: ürünler, sepet, üyelik, adres ve kapıda nakit/kart tercihi, gizli bağlantıyla sipariş takibi.
- Şirket: ürün/fiyat/stok düzenleme, sipariş listesi, dağıtıcı atama, şirket bilgileri ve hizmet bölgeleri.
- Dağıtım ekibi: atanan siparişler, harita bağlantısı, Yolda ve Teslim edildi güncellemeleri.
- Açık/koyu tema: üst menüdeki ay/güneş düğmesiyle geçiş, cihaz temasını başlangıçta kullanma ve seçimi hatırlama.
- Kalıcı D1 veritabanı, atomik stok düşümü, çift gönderim koruması ve sunucuda fiyat hesaplama.

Ürünler, paketler, fiyatlar ve hizmet bölgeleri örnektir. Herhangi bir markanın resmî kataloğu olarak kabul edilmemelidir. Gerçek satış öncesinde şirket panelinden doğrulanıp güncellenmelidir. Damacana depozitosu otomatik hesaplanmaz. Kapıda kart bir ödeme tercihidir; çevrimiçi tahsilat yapılmaz.

## Yerel çalıştırma

Node.js 24 önerilir. Harici paket kurulumu gerekmez.

```sh
node scripts/preview.mjs
```

Yerel adres: `http://127.0.0.1:4173`. Yerel şirket şifresi `local-admin-test`, dağıtım ekibi şifresi `local-driver-test`. Bunlar yalnızca bellek içi yerel denemede kullanılır; yayın şifreleri değildir. Yerel önizleme kapanınca deneme verileri silinir.

```sh
node --test worker/api.test.mjs scripts/theme.test.mjs
node scripts/check-ui.mjs
node scripts/build.mjs
node scripts/validate-artifact.mjs
```

## Yayın mimarisi

Kaynak kodu bu GitHub deposunda tutulur. Çalışan web uygulaması Cloudflare Workers uyumlu Sites sunucusunda, verileri D1 üzerinde çalışır. GitHub Pages sunucu kodu ve SQL veritabanını çalıştırmadığından tam uygulama için tek başına yeterli değildir. GitHub Actions her gönderimde test ve derleme kontrolü yapar; otomatik sunucu dağıtımı yapılandırılmamıştır.

Yayın için `DB` adlı D1 bağlaması, `ADMIN_KEY` ve `DRIVER_KEY` adlı sunucu sırları gerekir. `drizzle/` şeması yayın sırasında uygulanır. `.openai/hosting.json` mevcut Sites projesine aittir; bağımsız bir kurulumda kendi proje kimliğinizi ve veritabanınızı kullanın. Gerçek şifreler ve müşteri verileri bu depoya dahil değildir.

Şirket paneli yönetici şifresiyle, dağıtım ekranı ortak ekip şifresiyle korunur. Kişi bazlı dağıtıcı hesapları, SMS doğrulaması, otomatik rota planı ve çevrimiçi ödeme bu sürümde yoktur. Site sahibi mevcut yayın erişimini ayrıca yönetir.

## Dosyalar

- `worker/index.js`: sipariş, stok ve yetkilendirme API'si.
- `worker/ui.js`: müşteri, şirket ve dağıtıcı ekranları ile tema.
- `drizzle/`: veritabanı şeması.
- `scripts/`: önizleme, testler, derleme ve doğrulama.
- `.github/workflows/check.yml`: GitHub üzerinde otomatik kontroller.


### Çerkezköy adres önerisi

Sepette **Konumumu kullan** düğmesi tarayıcıdan izin ister. Konum, tarayıcıda yerel harita verisiyle karşılaştırılır; koordinatlar uygulama sunucusuna veya bir harita hizmetine gönderilmez. Sonuç tahminidir; kullanıcı onaylamadan adres alanına yazılmaz. Bina, kat ve daire elle girilir. Bu özellik şirketin hizmet bölgelerini değiştirmez.

Harita verisi © [OpenStreetMap katkıcıları](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Türetilmiş veri `worker/cerkezkoy-map.json` dosyasında ve yayında `/cerkezkoy-map.json` yolunda indirilebilir (GitHub Pages için proje köküne göre).


### Müşteri üyeliği

Katalog herkese açıktır. Yeni sipariş için müşteri hesabı zorunludur. Hesap, önceki siparişleri ve en son verilen siparişin teslimat bilgilerini gösterir; sonraki sepette bu bilgiler doldurulur ve düzenlenebilir. Eski misafir siparişleri otomatik olarak hiçbir üyeye bağlanmaz. Kullanıcı adı ve şifre ile giriş yapılır; şifre kaybolursa kayıt sırasında verilen tek kullanımlık kurtarma kodu kullanılır. SMS/e-posta gönderilmez. `0001_customer_members` şema güncellemesi verileri silmeden üyeliği ekler.


Site sahibi, yönetim için ayrı personel şifresi kullanmak yerine kendi müşteri hesabını `OWNER_MEMBER_ID` ayarıyla eşleştirebilir. Değer yalnızca sunucuda kullanılır, Hesabım ekranındaki hesap kimliğiyle eşleşir ve geçerli oturum olmadan yönetici erişimi vermez. Diğer müşteri ve dağıtıcı rolleri değişmez.

İlk yönetici girişinde şirket ve yetkili adı doldurulur. Daha sonra Şirket ayarları ekranından güncellenebilir. Yetkili kişinin adı müşteriye gösterilmez; erişim, isim alanından değil doğrulanmış yönetici hesabından gelir.

Şirket kurulumu: müşteriye görünen şirket adı, ticari unvan ve yetkili kişi ayrı alanlardır. İş telefonu ve şirket adresi isteğe bağlıdır. Girilen iş telefonu müşteriye gösterilir; ticari unvan, yetkili adı ve şirket adresi yönetim panelinde kalır.
