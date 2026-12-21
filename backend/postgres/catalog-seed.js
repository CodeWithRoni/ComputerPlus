// Starting catalog for a computer shop: categories, subcategories, brands and the specification filters
// that products can be tagged with. Loaded by `node backend/postgres/manage.js seed`; existing entries are kept.

export const groups = [
  ['Desktop', ['Gaming PC', 'Brand PC', 'All-in-One PC', 'Mini PC', 'Apple Mac']],
  ['Laptop', ['Gaming Laptop', 'Ultrabook', 'Business Laptop', 'MacBook', 'Laptop Bag', 'Laptop Accessories']],
  ['Component', ['Processor', 'Motherboard', 'Graphics Card', 'RAM (Desktop)', 'RAM (Laptop)', 'SSD', 'Hard Disk Drive',
    'Power Supply', 'Casing', 'CPU Cooler', 'Liquid Cooler', 'Casing Fan']],
  ['Monitor', ['Gaming Monitor', 'Office Monitor', 'Curved Monitor', '4K Monitor', 'Portable Monitor', 'Monitor Arm']],
  ['Storage', ['Portable SSD', 'Portable HDD', 'Pen Drive', 'Memory Card', 'NAS']],
  ['UPS & Power', ['Offline UPS', 'Online UPS', 'Mini UPS', 'IPS', 'Voltage Stabilizer', 'UPS Battery']],
  ['Networking', ['Router', 'Mesh Wi-Fi', 'Range Extender', 'Access Point', 'Network Switch', 'ONU', 'Wi-Fi Adapter',
    'LAN Card', 'Network Cable']],
  ['Accessories', ['Keyboard', 'Mouse', 'Keyboard & Mouse Combo', 'Mouse Pad', 'Headphone', 'Earbuds', 'Speaker',
    'Webcam', 'Microphone', 'Cable & Converter', 'USB Hub', 'Power Strip']],
  ['Gaming', ['Gaming Chair', 'Gaming Desk', 'Gamepad', 'Gaming Console', 'Gaming Headset']],
  ['Office Equipment', ['Printer', 'Scanner', 'Photocopier', 'Projector', 'Toner', 'Ink & Cartridge', 'POS Printer',
    'Barcode Scanner', 'Paper Shredder']],
  ['Security', ['IP Camera', 'CC Camera', 'Wi-Fi Camera', 'NVR', 'DVR', 'Camera Package']],
  ['Tablet', ['Android Tablet', 'iPad', 'Graphics Tablet']],
  ['Software', ['Windows', 'Microsoft Office', 'Antivirus']],
  ['Server', ['Server', 'Workstation', 'Server Rack']],
];

export const brands = [
  'A4Tech', 'Acer', 'ADATA', 'AMD', 'Anker', 'Antec', 'AOC', 'APC', 'Apollo', 'Apple', 'ASRock', 'ASUS', 'Baseus',
  'BenQ', 'Bitdefender', 'Brother', 'Canon', 'Colorful', 'Cooler Master', 'Corsair', 'Crucial', 'Cudy', 'D-Link',
  'Dahua', 'DeepCool', 'Dell', 'Edifier', 'Epson', 'ESET', 'EZVIZ', 'Fantech', 'G.Skill', 'Gigabyte', 'Havit',
  'Hikvision', 'HP', 'Huion', 'HyperX', 'Imou', 'Intel', 'JBL', 'Kaspersky', 'Kingston', 'Lenovo', 'Lexar', 'LG',
  'Lian Li', 'Logitech', 'Maxgreen', 'Mercusys', 'Microsoft', 'MikroTik', 'Montech', 'MSI', 'Netac', 'NZXT',
  'Palit', 'Pantum', 'Philips', 'PNY', 'Power Guard', 'Rapoo', 'Razer', 'Redragon', 'Ruijie', 'Samsung', 'SanDisk',
  'Sapphire', 'Seagate', 'Seasonic', 'Sony', 'TeamGroup', 'Tenda', 'Thermaltake', 'TP-Link', 'Transcend', 'Ubiquiti',
  'Ugreen', 'ViewSonic', 'Wacom', 'Western Digital', 'Xiaomi', 'Xigmatek', 'XP-Pen', 'Zotac',
];

export const attributes = [
  ['Processor', ['Intel Celeron', 'Intel Core i3', 'Intel Core i5', 'Intel Core i7', 'Intel Core i9', 'Intel Core Ultra 5',
    'Intel Core Ultra 7', 'Intel Core Ultra 9', 'AMD Ryzen 3', 'AMD Ryzen 5', 'AMD Ryzen 7', 'AMD Ryzen 9', 'Apple M3',
    'Apple M4']],
  ['RAM', ['4GB', '8GB', '16GB', '24GB', '32GB', '48GB', '64GB', '128GB']],
  ['Memory Type', ['DDR3', 'DDR4', 'DDR5', 'LPDDR5', 'LPDDR5X']],
  ['Storage Capacity', ['128GB', '256GB', '512GB', '1TB', '2TB', '4TB', '8TB']],
  ['Storage Type', ['SATA SSD', 'NVMe SSD', 'HDD', 'SSD + HDD']],
  ['Graphics', ['Integrated', 'NVIDIA GeForce RTX 3050', 'NVIDIA GeForce RTX 4050', 'NVIDIA GeForce RTX 4060',
    'NVIDIA GeForce RTX 4070', 'NVIDIA GeForce RTX 5050', 'NVIDIA GeForce RTX 5060', 'NVIDIA GeForce RTX 5070',
    'NVIDIA GeForce RTX 5080', 'NVIDIA GeForce RTX 5090', 'AMD Radeon RX 7600', 'AMD Radeon RX 9060 XT',
    'AMD Radeon RX 9070 XT']],
  ['Graphics Memory', ['4GB', '6GB', '8GB', '12GB', '16GB', '24GB', '32GB']],
  ['Display Size', ['13.3"', '14"', '15.6"', '16"', '17.3"', '21.5"', '23.8"', '27"', '31.5"', '34"']],
  ['Resolution', ['HD (1366×768)', 'Full HD (1920×1080)', 'WUXGA (1920×1200)', 'QHD (2560×1440)', '2.8K', '4K UHD (3840×2160)']],
  ['Refresh Rate', ['60Hz', '75Hz', '100Hz', '120Hz', '144Hz', '165Hz', '180Hz', '240Hz', '360Hz']],
  ['Panel Type', ['IPS', 'VA', 'TN', 'OLED']],
  ['Operating System', ['Windows 11 Home', 'Windows 11 Pro', 'FreeDOS', 'macOS']],
  ['CPU Socket', ['LGA1700', 'LGA1851', 'AM4', 'AM5']],
  ['Form Factor', ['ATX', 'Micro-ATX', 'Mini-ITX', 'E-ATX']],
  ['Power', ['450W', '550W', '650W', '750W', '850W', '1000W', '1200W']],
  ['Efficiency', ['80 Plus', '80 Plus Bronze', '80 Plus Gold', '80 Plus Platinum']],
  ['UPS Capacity', ['650VA', '1000VA', '1200VA', '1500VA', '2000VA', '3000VA']],
  ['Wi-Fi Standard', ['Wi-Fi 5', 'Wi-Fi 6', 'Wi-Fi 6E', 'Wi-Fi 7']],
  ['Connectivity', ['Wired', 'Wireless', 'Bluetooth', 'Wireless + Bluetooth']],
  ['Printer Type', ['Laser', 'Ink Tank', 'Inkjet', 'Dot Matrix']],
  ['Print Color', ['Monochrome', 'Color']],
  ['Color', ['Black', 'White', 'Grey', 'Silver', 'Blue', 'Red', 'Pink', 'Green']],
  ['Warranty', ['6 Months', '1 Year', '2 Years', '3 Years', '5 Years']],
];

// Information pages added as drafts: the owner reviews and edits them, then publishes from
// Admin → Content → Pages. "## " starts a heading and "- " a bullet point.
export const pages = [
  ['About Us', 'about-us', `Computer Plus is a computer and electronics shop. We sell laptops, desktop PCs, components, monitors, networking gear and accessories, and help customers choose the right parts for their needs.

## Why shop with us
- Genuine products with official warranty where the brand offers it
- Help choosing parts and checking compatibility with our PC Builder
- Cash on delivery across Bangladesh
- After-sales support for warranty claims

Edit this page in Admin → Content → Pages to tell customers your story, your showroom address and your opening hours.`],
  ['Contact Us', 'contact-us', `We are happy to help with orders, product questions and warranty claims.

## Showroom
Write your showroom address here.

## Phone and email
- Phone: write your support number
- Email: write your support email

## Opening hours
Saturday to Thursday, 10:00 AM to 8:00 PM. Write your own hours here.`],
  ['Warranty Policy', 'warranty-policy', `Most products come with the manufacturer's warranty. The warranty period is shown on the product page.

## How to claim warranty
- Bring the product with its box, accessories and invoice to our service desk
- We check the product and send it to the brand's service centre when needed
- Repair or replacement usually takes 7 to 21 working days, depending on the brand

## Warranty does not cover
- Physical damage, burns, liquid damage or broken seals and stickers
- Damage from unstable electricity without a UPS or stabilizer
- Software problems, viruses and data loss

Please back up your data before handing over any storage device or computer.`],
  ['Refund & Return Policy', 'refund-and-return-policy', `Please check your product when it is delivered.

## Returns
- Report a damaged, wrong or missing item within 3 days of delivery
- The product must be unused, in its original box with all accessories and the invoice
- We replace the product or refund you after inspection

## Refunds
- Refunds are sent within 7 working days after the returned product is approved
- Cash on delivery orders are refunded by bKash or bank transfer
- Delivery charges are refunded only when the product was wrong or damaged

Opened software, consumables (toner, ink) and products with a broken warranty seal cannot be returned.`],
  ['Delivery Information', 'delivery-information', `We deliver across Bangladesh.

## Delivery time
- Inside the city: 1 to 2 working days
- Outside the city: 2 to 5 working days

## Delivery charge
The delivery charge for your area is shown at checkout before you place the order.

## Cash on delivery
Pay when you receive the product. Please check the product in front of the delivery person.`],
  ['Privacy Policy', 'privacy-policy', `We collect only the information needed to process your orders and support you.

## What we collect
- Your name, phone number, email and delivery address
- Your orders, wishlist and saved PC builds

## How we use it
- To deliver your orders and contact you about them
- To provide warranty and after-sales support

We do not sell your information. Delivery partners receive only what they need to deliver your order. To update or delete your account, contact us.`],
  ['Terms & Conditions', 'terms-and-conditions', `By using this website and placing an order, you agree to these terms.

## Prices and stock
- Prices and availability can change without notice
- If a product becomes unavailable after you order, we will contact you and cancel or replace it

## Orders
- We may call you to confirm your order before delivery
- We may cancel orders with incorrect contact details

## Warranty
Warranty is provided according to our Warranty Policy.`],
];
