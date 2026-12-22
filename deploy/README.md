# Computer Plus VPS-এ চালানো (Ubuntu + PostgreSQL)

সার্ভারে সব কিছুর নাম `computerplus`: service, database, Linux user, ফোল্ডার (`/opt/computerplus`) আর কমান্ড (`computerplus-manage`, `computerplus-update`, `computerplus-rollback`, `computerplus-backup`)।

Computer Plus দুই রকম সার্ভারে চলে, setup script নিজেই বুঝে নেয় কোনটা:

- **Karvio-র VPS-এ, Karvio-র পাশে।** সেখানে Caddy আগে থেকেই 80/443 port-এ চলে। Computer Plus শুধু নিজের Caddy site ফাইল যোগ করে। Karvio-র nginx, firewall, certificate কিছুই বদলায় না।
- **আলাদা নতুন VPS-এ।** Script নিজেই nginx বসায়, certbot দিয়ে HTTPS নেয় আর firewall চালু করে।

```
ব্রাউজার ──HTTPS──▶ Caddy বা nginx (80/443) ──▶ Computer Plus (127.0.0.1:3001) ──▶ PostgreSQL (localhost)
                     Karvio-র shop-গুলো ──▶ Karvio (127.0.0.1:8787)
```

Karvio-র মতোই update হয়:

```
GitHub-এ push ──▶ "Test Computer Plus" (সব test) ──▶ Actions → "Deploy to VPS" বোতাম ──▶ VPS
```

শুধু যে commit সব test পাস করেছে সেটাই VPS-এ যেতে পারে। VPS নতুন version আলাদা folder-এ build করে, database-এর backup নেয়, তারপর switch করে। নতুন version চালু না হলে নিজেই আগেরটায় ফিরে যায়।

## যা লাগবে

- Ubuntu 22.04 বা 24.04 VPS, root বা `sudo` access
- **RAM:** Computer Plus নিজে প্রায় ১৫০ MB নেয় (সর্বোচ্চ ৪৫০ MB পর্যন্ত সীমা দেওয়া), update-এর সময় build-এ আরও কিছু লাগে। Karvio-র VPS-এ রাখলে আগে `free -h` দেখে নিন। Karvio-র গাইড একাধিক app-এর জন্য ৪ GB RAM বলে। ২ GB হলে চলবে, তবে swap থাকতে হবে (Karvio-র setup ২ GB swap দেয়)।
- Domain: `computerplus.com.bd`। DNS-এ দুটো **A record**, দুটোই VPS-এর IP-তে:
  - `@` (মানে `computerplus.com.bd`)
  - `www` (মানে `www.computerplus.com.bd`)

  `ping computerplus.com.bd` দিলে VPS-এর IP আসলে বুঝবেন ঠিক আছে। DNS ছড়াতে কয়েক মিনিট থেকে কয়েক ঘণ্টা লাগতে পারে।

## ০. শুধু Karvio-র VPS-এর জন্য: আগে Karvio update

Karvio প্রতিটা update-এ `/etc/caddy/Caddyfile` নতুন করে লেখে, তাই অন্য site সেখানে হাতে বসালে মুছে যায়। Karvio-র নতুন version `/etc/caddy/sites/*.caddy` থেকে বাড়তি site পড়ে (Karvio-র pull request "Caddy: load extra sites from /etc/caddy/sites/")। তাই:

1. Karvio-র ওই pull request merge করুন।
2. Karvio repo → Actions → **Deploy to VPS** → Run workflow।
3. VPS-এ দেখে নিন: `grep sites /etc/caddy/Caddyfile` একটা `import` লাইন দেখাবে।

এই লাইন না থাকলে Computer Plus-এর setup script কিছু না বদলে থেমে যাবে।

## ১. সার্ভারে Computer Plus বসানো

VPS-এ SSH দিয়ে ঢুকে চালান (email-টা নিজের দিয়ে বদলাবেন। Karvio-র VPS-এ email লাগে না, Caddy নিজেই certificate নেয়):

```bash
curl -fsSL https://raw.githubusercontent.com/CodeWithRoni/ComputerPlus/main/deploy/setup-ubuntu.sh -o setup-ubuntu.sh
sudo bash setup-ubuntu.sh computerplus.com.bd you@example.com
```

Script যা করে:

1. দরকার হলে Node.js 22 আর PostgreSQL install করে (আগে থেকে থাকলে হাত দেয় না)
2. `computerplus` নামে আলাদা system user বানায়। App root হিসেবে চলে না।
3. আলাদা database `computerplus` আর random password বানিয়ে `/etc/computerplus/computerplus.env`-এ রাখে। Karvio-র database ছোঁয় না।
4. Code `/opt/computerplus/src`-এ আনে, `/opt/computerplus/releases/…`-এ build করে, table বানায় আর `computerplus` service চালু করে
5. শুরুর catalog যোগ করে: ১৪টা category, ১০৪টা subcategory, ৮৫টা brand, ২৩টা filter, আর ৭টা তথ্যের পেজ draft হিসেবে (warranty, refund ইত্যাদি)। এগুলো Admin → Content → Pages থেকে নিজের তথ্য বসিয়ে publish করবেন।
6. Karvio-র VPS-এ `/etc/caddy/sites/computerplus.caddy` লিখে Caddy reload করে। Caddy নিজেই HTTPS certificate নেয়।
   আলাদা VPS-এ nginx, firewall আর certbot দিয়ে HTTPS সাজায়।
7. প্রতিদিন রাত ৩:৩০-এ database backup চালু করে (১৪ দিন রাখা থাকে)

Script আবার চালালেও ক্ষতি নেই। আগের database, password আর setting থাকে।

## ২. প্রথম admin account

```bash
sudo computerplus-manage create-admin
```

Username, email আর password চাইবে (password স্ক্রিনে দেখাবে না)। তারপর `https://computerplus.com.bd/admin`-এ login করুন। পরের admin বা staff account বানাবেন **Team & Security → Administrators** থেকে।

## ৩. GitHub থেকে deploy চালু করা (একবারই)

VPS-এ:

```bash
sudo bash /opt/computerplus/src/deploy/enable-github-deploy.sh <VPS-এর IP>
```

এটা `computerplus-deploy` নামে একটা user বানায়। এই user শুধু `computerplus-update <commit>` চালাতে পারে, আর কিছু না। Script শেষে তিনটা মান দেখাবে। সেগুলো GitHub-এ **ComputerPlus** repo → Settings → Secrets and variables → Actions → New repository secret-এ যোগ করুন:

- `VPS_HOST`
- `VPS_KNOWN_HOSTS`
- `VPS_SSH_KEY`

নামগুলো Karvio-র secret-এর মতোই, কিন্তু মান আলাদা (আলাদা key)। Karvio-র deploy key-তে কোনো প্রভাব পড়ে না।

GitHub-এ repo → Settings → Environments-এ `vps` নামের environment-এ চাইলে "Required reviewers" দিতে পারেন। তাহলে deploy চালানোর আগে আপনার অনুমতি চাইবে।

## ৪. প্রতিবার update

1. Code GitHub-এর `main`-এ push করুন (বা pull request merge করুন)।
2. **Test Computer Plus** নিজে চলবে: build, script check, তারপর আসল PostgreSQL আর browser-এ ১৩০টার বেশি test। Actions tab-এ সবুজ টিক দেখবেন।
3. Actions → **Deploy to VPS** → Run workflow। Commit খালি রাখলে সবশেষ পাস করা commit যাবে। কোনো commit test পাস না করলে deploy হবেই না।

VPS-এ যা হয়: নতুন version আলাদা folder-এ build → database backup (`/var/backups/computerplus/computerplus-pre-update-….dump`) → table update → switch → চালু হলো কিনা দেখে। Build ভাঙলে পুরোনো version-ই চলতে থাকে। নতুন version চালু না হলে নিজেই আগের version-এ ফিরে যায়।

## ৫. প্রতিদিনের কাজ

| কাজ | Command |
| --- | --- |
| VPS থেকেই update (GitHub ছাড়া) | `sudo computerplus-update` (main) বা `sudo computerplus-update <commit>` |
| আগের version-এ ফেরা | `sudo computerplus-rollback` |
| কোন কোন version আছে | `ls /opt/computerplus/releases` (শেষ ৫টা রাখা থাকে) |
| Log দেখা | `journalctl -u computerplus -f` |
| Restart | `sudo systemctl restart computerplus` |
| এখনই backup | `sudo computerplus-backup` |
| Backup-গুলো কোথায় | `/var/backups/computerplus/` |
| একটা backup ফিরিয়ে আনা | `sudo systemctl stop computerplus && sudo -u postgres pg_restore --clean --if-exists -d computerplus /var/backups/computerplus/FILE.dump && sudo systemctl start computerplus` |

### Google Drive-এ পুরো সার্ভারের backup (Karvio-র VPS-এ)

Karvio-র রাত ১২টার backup (`karvio-nightly`) পুরো VPS-কে একটা তালাবদ্ধ ফাইলে আপনার Google Drive-এ পাঠায়। এতে থাকে:
- Karvio আর তার সব shop
- Computer Plus-এর database, setting, Caddy ফাইল আর GitHub deploy key
- সার্ভারের অন্য সব database
- সার্ভারের SSH পরিচয়

Computer Plus setup আর প্রতিটা update-এর সময় `/etc/server-apps.d/computerplus.app`-এ নিজেকে নিবন্ধন করে। তাই এটা আপনাআপনি backup-এ থাকে।

**নতুন VPS-এ সরানো:**
1. নতুন VPS-এ Karvio install করুন।
2. `karvio-restore-server` চালান। এটা Karvio ফিরিয়ে আনবে, Computer Plus GitHub থেকে নতুন করে বসিয়ে আগের data আর setting বসাবে, তারপর একটা তালিকা দেখাবে কোথায় কোথায় নতুন IP দিতে হবে।
3. সেই তালিকা অনুযায়ী Cloudflare-এ `computerplus.com.bd`, `www` (আর Karvio-র record) নতুন IP-তে দিন।
4. GitHub-এ প্রতিটা repo-র `VPS_HOST` secret বদলান। `VPS_SSH_KEY` আর `VPS_KNOWN_HOSTS` আগের মতোই থাকবে।

বিস্তারিত Karvio-র `docs/OPERATIONS.md`-এর section 6-এ। VPS-এর ভেতরের `/var/backups/computerplus`-এর রাতের backup এর বাইরে বাড়তি নিরাপত্তা।

## ৬. Email আর SMS (ঐচ্ছিক, তবে ভালো)

সবচেয়ে সহজ উপায় admin panel থেকে সেট করা: **Settings → Email & SMS Gateway**। শুধু মূল admin এটা খুলতে পারে, staff পারে না।

- **Email (SMTP):** server, port, username, password, sender-এর নাম আর ঠিকানা, আর নতুন order-এর email কোন ঠিকানায় যাবে। Gmail হলে 2-step verification চালু করে একটা **App password** বানিয়ে সেটা দিন।
- **SMS:** provider বেছে নিন (BulkSMSBD, Alpha SMS, MiM SMS, অথবা অন্য), তারপর API key আর Sender ID দিন। কোন কোন ধাপে SMS যাবে সেটাও বেছে নিন।
- Save করার পর "Send test email" আর "Send test SMS" দিয়ে পরীক্ষা করুন।
- Password আর API key একবার save করলে আর দেখানো হয় না, শুধু "saved" দেখায়। ঘর খালি রেখে save করলে আগেরটাই থাকে। এগুলো শুধু সার্ভারের database-এ থাকে, storefront-এ কখনো যায় না। Backup-এ database থাকে, আর backup gpg দিয়ে তালা দেওয়া।

Email চালু থাকলে:
- নতুন customer account email দিয়ে confirm করতে হয়।
- "Forgotten Password" কাজ করে।
- account থেকে order করলে customer প্রতিটা ধাপে email পায়।
- নতুন order-এর email দোকানের ঠিকানায় যায়।

SMS চালু থাকলে customer প্রতিটা বেছে নেওয়া ধাপে SMS পায়, সাথে order track করার লিংক। Admin → Orders-এ কোনো order খুললে "Messages to the customer" অংশে দেখাবে কোন email বা SMS গেছে আর কোনটা যায়নি।

পুরনো উপায়ও এখনো কাজ করে: `/etc/computerplus/computerplus.env`-এ `SMTP_URL`, `MAIL_FROM`, `SMS_URL` ইত্যাদি লেখা (`deploy/computerplus.env.example` দেখুন)। Admin panel-এ একবার save করলে তখন থেকে panel-এর settings-ই চলে।

### Online payment (SSLCommerz)

Admin → **Settings → Payment Gateways**-এর উপরে "SSLCommerz online payment" অংশ আছে।

1. প্রথমে **Sandbox** mode-এ sandbox-এর store ID আর password দিন। Sandbox account খোলা যায় https://sandbox-gw.sslcommerz.com/register থেকে। তারপর "Online payment on" চালু করে save করুন।
2. Checkout-এ "Pay online" দেখাবে। একটা test order করে sandbox-এর test card বা bKash দিয়ে পরীক্ষা করুন।
3. সব ঠিক থাকলে mode **Live** করে আসল store ID আর password দিন।
4. SSLCommerz merchant panel-এ (My Store → IPN Settings) IPN address দিন: `https://computerplus.com.bd/pay/sslcommerz/ipn`

কীভাবে কাজ করে:
- Order আগে unpaid হিসেবে save হয়, তারপর customer SSLCommerz-এর পেজে গিয়ে টাকা দেয়।
- ফিরে আসার পর সার্ভার SSLCommerz-এর validation API দিয়ে মিলিয়ে দেখে: লেনদেন আসল কিনা, টাকার পরিমাণ order-এর মোটের সমান কিনা, আর currency BDT কিনা। সব মিললে তবেই order "paid" হয়।
- টাকা না দিলে বা cancel করলে order থেকে যায়। Customer "Try the payment again" বা Track পেজের "Pay now" দিয়ে আবার দিতে পারে।
- নতুন order-এর SMS/email online order-এর ক্ষেত্রে টাকা পাওয়ার পর যায়।
- Admin → Orders-এ order খুললে প্রতিটা payment চেষ্টা দেখায়: card বা wallet-এর ধরন, bank ref, আর SSLCommerz "risky" বললে ⚠ চিহ্ন। Risky payment হলে পণ্য পাঠানোর আগে customer-কে ফোন করে নিশ্চিত হয়ে নিন।
- টাকা না দেওয়া online order-এর stock আটকে থাকে। দরকার না হলে admin থেকে cancel করে দিন।

### Courier: Steadfast আর Pathao

Admin → **Settings → Courier Services**।

- **Steadfast:** merchant panel থেকে API key আর Secret key দিন, "Steadfast on" চালু করে save করুন, তারপর "Check Steadfast connection" চাপুন। Balance দেখালে সংযোগ ঠিক আছে। পেজে একটা Callback URL আর Auth token দেখাবে। Steadfast merchant panel-এর webhook settings-এ এ দুটো দিলে parcel-এর খবর সাথে সাথে চলে আসবে।
- **Pathao:** merchant panel → Developers API থেকে Client ID আর Client secret দিন, সাথে merchant panel-এর email আর password। Save করে "Load my stores" চাপুন, pickup store বেছে নিয়ে আবার save করুন। প্রথমে Sandbox mode-এ পরীক্ষা করে নিতে পারেন।

Order পাঠানো: Admin → Orders → order খুলুন → "Courier & COD" অংশে courier বেছে নিন, তারপর "Book parcel with …" চাপুন।
- COD order হলে টাকার ঘরে নিজে থেকেই order-এর মোট বসে থাকে। আগে টাকা পেয়ে গেলে ০ থাকে। দরকার হলে বদলাতে পারেন।
- Book হলে consignment আর tracking নম্বর order-এ জমা হয়। Order "shipped" হয়ে যায়, আর customer tracking নম্বরসহ SMS পায়।
- Parcel deliver হলে order নিজে থেকেই "delivered" হয়, আর customer SMS পায়। খবর আসে Steadfast-এর webhook থেকে, "Check status now" বোতাম থেকে, আর প্রতি ৩০ মিনিটে সার্ভার নিজেই জিজ্ঞেস করে।
- Courier কোনো ভুল ধরলে (যেমন ফোন নম্বর ভুল) সেটা বাংলা-ইংরেজি যেভাবে courier পাঠায় সেভাবেই দেখায়, আর order আগের মতো থাকে।

## ৭. দোকান সাজানো (admin panel)

- **Settings**: দোকানের নাম, লোগো, low-stock সীমা। **Delivery Zones**, **Payment Gateways**: delivery charge, bKash
- **Catalog**: Category, Brand, Attribute (filter), তারপর Product। Product-এ RAM, processor-এর মতো filter বেছে দিলে সেগুলো filter আর compare-এ দেখাবে।
- **Catalog → Reviews & Questions**: নতুন review publish করা, প্রশ্নের উত্তর দেওয়া
- **Marketing**: Coupons, Flash Deal (countdown সহ), Storefront Banners
- **Content**: Pages (footer-এ আসে), Articles (Blog)
- **Settings → Tax Rules**: VAT লাগলে একটা rule Active করুন

## খেয়াল রাখবেন

- মূল ঠিকানা `https://computerplus.com.bd`। `www.` দিয়ে এলে মূল ঠিকানায় পাঠায়।
- Domain বদলালে `/etc/computerplus/computerplus.env`-এ `STORE_URL` আর `/etc/caddy/sites/computerplus.caddy` (বা nginx-এর ফাইল) বদলে reload/restart করুন।
- Computer Plus port 3001 ব্যবহার করে, Karvio 8787। দুটো আলাদা database, আলাদা user, আলাদা service।
- Android app `https://computerplus.com.bd/` খোলে। Site চালু হলে app-এর নতুন build বানাবেন।
