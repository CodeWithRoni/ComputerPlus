# Computer Plus নিজের VPS-এ চালানো (Ubuntu + PostgreSQL)

(Code-এর ভেতরের নাম `geargrid`: সার্ভারের service, database, user আর folder-এর নাম `geargrid`ই থাকবে। Customer শুধু **Computer Plus** দেখবে।)

এই নির্দেশিকা মেনে Computer Plus আপনার নিজের সার্ভারে চলবে: storefront, admin panel, API আর database সব এক জায়গায়। Supabase বা GitHub Pages লাগবে না।

```
ব্রাউজার ──HTTPS──▶ nginx (80/443) ──▶ Computer Plus Node server (127.0.0.1:3001) ──▶ PostgreSQL (localhost)
                                         ├─ /            storefront
                                         ├─ /admin.html  admin panel
                                         ├─ /api         API
                                         └─ /media/...   upload করা ছবি (database-এ রাখা)
```

## যা লাগবে

- Ubuntu 22.04 বা 24.04 VPS, কমপক্ষে ১ GB RAM (২ GB হলে ভালো), root বা `sudo` access
- একটা domain, যেমন `shop.example.com`
- Domain-এর DNS-এ একটা **A record**, যেটা VPS-এর IP-তে point করে। HTTPS চালু করার আগে এটা কাজ করতে হবে। `ping shop.example.com` দিলে VPS-এর IP আসলে বুঝবেন ঠিক আছে।

## ১. সার্ভারে Computer Plus বসানো

VPS-এ SSH দিয়ে ঢুকে এই দুই লাইন চালান। `shop.example.com` আর email-টা নিজের দিয়ে বদলে নেবেন:

```bash
curl -fsSL https://raw.githubusercontent.com/codeWithRoni/geargrid/main/deploy/setup-ubuntu.sh -o setup-ubuntu.sh
sudo bash setup-ubuntu.sh shop.example.com you@example.com
```

Email-টা শুধু Let's Encrypt-এর certificate-এর নোটিশের জন্য। Script নিজে থেকে এগুলো করে:

1. Node.js 22, PostgreSQL, nginx, certbot আর firewall (ufw) install করে
2. `geargrid` নামে একটা আলাদা system user বানায়। App root হিসেবে চলে না।
3. Database আর একটা random password বানিয়ে `/etc/geargrid/geargrid.env`-এ রাখে
4. Code `/opt/geargrid/app`-এ এনে build করে, আর database-এর table তৈরি করে
5. `geargrid` systemd service চালু করে (reboot হলেও নিজে থেকে চালু হবে)
6. nginx সাজায়, firewall-এ শুধু SSH, HTTP আর HTTPS খোলা রাখে, তারপর HTTPS certificate নেয়
7. প্রতিদিন রাত ৩:৩০-এ database backup চালু করে (১৪ দিনের রাখা থাকে)

Script আবার চালালেও কোনো ক্ষতি নেই। আগের database, password আর setting যেমন আছে তেমনই থাকবে।

## ২. প্রথম admin account বানানো

```bash
sudo -u geargrid bash -c "set -a; . /etc/geargrid/geargrid.env; set +a; cd /opt/geargrid/app && node backend/postgres/manage.js create-admin"
```

Username, email আর password চাইবে। Password টাইপ করার সময় স্ক্রিনে দেখাবে না। তারপর `https://shop.example.com/admin.html`-এ login করুন। পরের admin বা staff account বানাবেন admin panel-এর **Settings → Administrators** থেকে, আর role (Viewer, Orders, Inventory, Finance) সেখান থেকেই ঠিক করবেন।

## ৩. দোকান সাজানো (admin panel থেকে)

- **Settings**: দোকানের নাম, লোগো, notice, low-stock সীমা
- **Shipping** আর **bKash**: delivery charge, bKash নম্বর
- **Catalog**: Category, Subcategory, Brand (Excel থেকে import করা যায়), Attribute, তারপর Product
- **Marketing → Coupons**: coupon code আর কত শতাংশ ছাড়। Status **Active** হলে checkout-এ কাজ করবে।
- **Finance → Tax Rules**: VAT লাগলে একটা rule Active করুন। Checkout-এ customer আগে থেকেই VAT দেখতে পাবে।
- **Footer**, **Signup Email**: footer-এর link আর customer-এর confirmation email-এর চেহারা

## ৪. Email (ঐচ্ছিক, তবে ভালো)

Email সেট না করলে নতুন customer account সাথে সাথেই চালু হয়ে যায়, কিন্তু "Forgotten Password" কাজ করে না। Email চালু করতে `/etc/geargrid/geargrid.env`-এ এই দুই লাইন যোগ করুন:

```bash
sudo nano /etc/geargrid/geargrid.env
```
```
SMTP_URL=smtps://USERNAME:PASSWORD@smtp.example.com:465
MAIL_FROM="Computer Plus <no-reply@example.com>"
```

Username-এ `@` থাকলে সেটা `%40` লিখবেন। যেকোনো SMTP চলবে: আপনার hosting-এর mail, Gmail-এর App Password, Brevo, Mailgun ইত্যাদি। তারপর `sudo systemctl restart geargrid`। Email চালু হলে নতুন customer-কে email-এর link খুলে account confirm করতে হবে, আর password reset ও email বদলানোও email দিয়ে হবে।

## ৫. প্রতিদিনের কাজ

| কাজ | Command |
| --- | --- |
| নতুন code-এ update করা (আগে নিজে backup নেয়) | `sudo bash /opt/geargrid/app/deploy/update.sh` |
| Log দেখা | `journalctl -u geargrid -f` |
| Restart | `sudo systemctl restart geargrid` |
| এখনই backup নেওয়া | `sudo /usr/local/sbin/geargrid-backup` |
| Backup-গুলো কোথায় | `/var/backups/geargrid/` |
| একটা backup ফিরিয়ে আনা | `sudo systemctl stop geargrid && sudo -u postgres pg_restore --clean --if-exists -d geargrid /var/backups/geargrid/FILE.dump && sudo systemctl start geargrid` |

Backup ফাইলগুলো মাঝে মাঝে VPS-এর বাইরে (নিজের কম্পিউটার বা cloud storage) কপি করে রাখবেন। VPS নষ্ট হলে সার্ভারের ভেতরের backup-ও হারিয়ে যাবে।

## কিছু জিনিস খেয়াল রাখবেন

- Site সবসময় ঠিক যে domain দিয়ে সেটআপ করেছেন সেই domain দিয়েই খুলবেন। নিরাপত্তার জন্য অন্য ঠিকানা থেকে API-তে request এলে server তা বাতিল করে দেয়। `www.` দিয়েও চালাতে চাইলে DNS-এ `www` যোগ করে `sudo certbot --nginx -d shop.example.com -d www.shop.example.com` চালান, আর www থেকে মূল domain-এ redirect রাখুন।
- Domain বদলালে `/etc/geargrid/geargrid.env`-এ `STORE_URL` বদলে service restart করুন।
- Android app এখনো GitHub Pages-এর ঠিকানা খোলে। নতুন domain-এ নিতে হলে `android/app/src/main/java/com/codewithroni/electronicsecommerce/MainActivity.java`-এ ঠিকানাটা বদলাতে হবে।
- GitHub Pages-এর workflow এখন শুধু হাতে চালালে চলে, কারণ Pages-এ `/api` নেই।
- একটা order cancel করলে তার product-গুলো stock-এ ফেরত যায়। আবার অন্য status দিলে stock আবার কমে যায়।
