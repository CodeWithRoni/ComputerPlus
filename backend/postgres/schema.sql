-- Computer Plus on plain PostgreSQL (14+). Safe to run more than once.
begin;

create table if not exists accounts (
  id uuid primary key,
  email varchar(254) not null unique,
  username varchar(32) unique,
  password_hash varchar(200) not null,
  is_admin boolean not null default false,
  verified boolean not null default false,
  profile jsonb not null default '{}'
);

create table if not exists auth_tokens (
  token_hash bytea primary key,
  account_id uuid not null references accounts(id) on delete cascade,
  purpose text not null check (purpose in ('access', 'refresh', 'confirm', 'reset', 'recovery', 'email')),
  expires_at bigint not null,
  email varchar(254)
);
create index if not exists auth_tokens_account_purpose on auth_tokens (account_id, purpose);

create table if not exists product_groups (
  id varchar(191) primary key,
  name varchar(100) not null unique
);

create table if not exists product_categories (
  id varchar(191) not null,
  group_id varchar(191) not null references product_groups(id),
  name varchar(100) not null,
  primary key (group_id, id),
  unique (group_id, name)
);

create table if not exists product_brands (
  id varchar(191) primary key,
  name varchar(100) not null unique
);

create table if not exists store_settings (
  singleton integer primary key check (singleton = 1),
  settings jsonb not null
);
insert into store_settings values (1, '{}') on conflict do nothing;

create table if not exists products (
  id varchar(191) primary key,
  name varchar(255) not null,
  sku varchar(191) not null default '',
  description text not null default '',
  price numeric(16, 2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  group_id varchar(191) references product_groups(id),
  category_id varchar(191),
  brand_id varchar(191) references product_brands(id),
  unit varchar(32) not null default 'pcs',
  image text not null default '',
  active boolean not null default true,
  pc_specs jsonb,
  compare_at_price numeric(16, 2),
  created_at timestamptz not null default now(),
  foreign key (group_id, category_id) references product_categories(group_id, id)
);
create index if not exists products_active_created on products (active, created_at desc, id);
-- More pictures shown after the main image on the product page (HTTPS links, up to 8).
alter table products add column if not exists gallery jsonb not null default '[]';
alter table products add column if not exists features jsonb not null default '[]';
alter table products add column if not exists specs jsonb not null default '[]';
alter table product_brands add column if not exists logo text not null default '';
-- Search engine listing: title, description and focus keyword (empty = made from the product).
alter table products add column if not exists seo jsonb not null default '{}';

-- Attribute and option names are unique regardless of letter case.
create table if not exists attributes (
  id uuid primary key,
  name varchar(80) not null
);
create unique index if not exists attributes_name_ci on attributes (lower(name));

create table if not exists attribute_values (
  id uuid primary key,
  attribute_id uuid not null references attributes(id) on delete cascade,
  name varchar(80) not null
);
create unique index if not exists attribute_values_name_ci on attribute_values (attribute_id, lower(name));

create table if not exists product_attribute_values (
  product_id varchar(191) not null references products(id) on delete cascade,
  value_id uuid not null references attribute_values(id),
  primary key (product_id, value_id)
);
create index if not exists product_attribute_values_value on product_attribute_values (value_id);

create table if not exists orders (
  order_no varchar(32) primary key,
  client_ref varchar(100) not null unique,
  customer_id uuid references accounts(id) on delete set null,
  name varchar(255) not null,
  phone varchar(20) not null,
  address text not null,
  area varchar(16) not null,
  note varchar(300) not null default '',
  payment varchar(16) not null,
  bkash_sender varchar(64) not null default '',
  bkash_trx varchar(128) not null default '',
  payment_status varchar(20) not null default 'pending',
  delivery numeric(16, 2) not null,
  total numeric(18, 2) not null,
  status varchar(20) not null default 'new',
  created_at timestamptz not null default now()
);
create index if not exists orders_created on orders (created_at desc, order_no);
create index if not exists orders_customer on orders (customer_id, created_at desc, order_no);
create index if not exists orders_phone on orders (phone);

-- Settings only the server reads (email server, SMS gateway, payment keys); never sent to the storefront.
create table if not exists private_settings (
  name varchar(32) primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- Online payments (SSLCommerz): one row per attempt to pay an order.
create table if not exists payment_attempts (
  tran_id varchar(48) primary key,
  order_no varchar(32) not null references orders(order_no) on delete cascade,
  amount numeric(18, 2) not null,
  status varchar(16) not null default 'started' check (status in ('started', 'paid', 'failed', 'cancelled')),
  session_key varchar(100) not null default '',
  val_id varchar(100) not null default '',
  bank_tran_id varchar(100) not null default '',
  card_type varchar(60) not null default '',
  risk boolean not null default false,
  detail varchar(200) not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists payment_attempts_order on payment_attempts (order_no, created_at);

-- Every order email and SMS attempt, shown on the order in the admin panel.
create table if not exists order_notifications (
  id bigserial primary key,
  order_no varchar(32) not null references orders(order_no) on delete cascade,
  channel varchar(8) not null check (channel in ('email', 'sms')),
  recipient varchar(254) not null,
  step varchar(16) not null,
  ok boolean not null,
  error varchar(300) not null default '',
  created_at timestamptz not null default now()
);
create index if not exists order_notifications_order on order_notifications (order_no, created_at);

create table if not exists order_items (
  order_no varchar(32) not null references orders(order_no),
  product_id varchar(191) not null,
  name varchar(255) not null,
  unit varchar(32) not null,
  qty integer not null check (qty > 0),
  price numeric(16, 2) not null,
  total numeric(18, 2) not null,
  primary key (order_no, product_id)
);
create index if not exists order_items_product on order_items (product_id);

create table if not exists order_log (
  id bigserial primary key,
  order_no varchar(32) not null references orders(order_no),
  status varchar(20) not null,
  at timestamptz not null default now()
);
create index if not exists order_log_order on order_log (order_no, at, id);

create table if not exists media (
  id uuid primary key,
  content_type varchar(32) not null,
  content bytea not null
);

create or replace function touch_updated_at() returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table if not exists admin_workspace_records (
  id uuid primary key,
  section varchar(32) not null,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
create index if not exists admin_workspace_section on admin_workspace_records (section, updated_at);
drop trigger if exists admin_workspace_touch on admin_workspace_records;
create trigger admin_workspace_touch before update on admin_workspace_records
  for each row execute function touch_updated_at();

create table if not exists admin_activity (
  id bigserial primary key,
  admin_id uuid not null,
  action varchar(100) not null,
  created_at timestamptz not null default now()
);

create table if not exists admin_roles (
  account_id uuid primary key references accounts(id) on delete cascade,
  role text not null check (role = 'viewer')
);

create table if not exists admin_staff_permissions (
  account_id uuid primary key references accounts(id) on delete cascade,
  permission varchar(24) not null check (permission in ('orders', 'inventory', 'finance'))
);

create table if not exists order_adjustments (
  order_no varchar(32) primary key references orders(order_no),
  coupon varchar(32) not null,
  discount numeric(16, 2) not null,
  tax numeric(16, 2) not null
);

create table if not exists admin_shipments (
  order_no varchar(32) primary key references orders(order_no),
  courier varchar(100) not null,
  tracking varchar(120) not null,
  status varchar(24) not null,
  cod_received numeric(18, 2),
  updated_at timestamptz not null default now()
);
-- Parcels booked through a courier connection (Steadfast, Pathao).
alter table admin_shipments add column if not exists consignment_id varchar(60) not null default '';
alter table admin_shipments add column if not exists courier_status varchar(60) not null default '';
alter table admin_shipments add column if not exists cod_amount numeric(18, 2);
create index if not exists admin_shipments_consignment on admin_shipments (consignment_id) where consignment_id <> '';
drop trigger if exists admin_shipments_touch on admin_shipments;
create trigger admin_shipments_touch before update on admin_shipments
  for each row execute function touch_updated_at();

create table if not exists admin_inventory_changes (
  id bigserial primary key,
  product_id varchar(191) not null,
  actor uuid not null,
  old_price numeric(16, 2) not null,
  new_price numeric(16, 2) not null,
  old_stock integer not null,
  new_stock integer not null,
  created_at timestamptz not null default now()
);
create index if not exists admin_inventory_product on admin_inventory_changes (product_id, id);

create table if not exists product_purchase_costs (
  product_id varchar(191) primary key references products(id) on delete cascade,
  unit_cost numeric(16, 2) not null
);

create table if not exists order_purchase_costs (
  order_no varchar(32) not null,
  product_id varchar(191) not null,
  unit_cost numeric(16, 2) not null,
  primary key (order_no, product_id),
  foreign key (order_no, product_id) references order_items(order_no, product_id)
);

-- Customer reviews wait for an administrator before they appear on the product page.
create table if not exists product_reviews (
  id uuid primary key,
  product_id varchar(191) not null references products(id) on delete cascade,
  account_id uuid not null references accounts(id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  body varchar(2000) not null,
  status varchar(12) not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  created_at timestamptz not null default now(),
  unique (product_id, account_id)
);
create index if not exists product_reviews_product on product_reviews (product_id, status, created_at desc);
create index if not exists product_reviews_status on product_reviews (status, created_at desc);

-- Questions appear on the product page once an administrator answers and publishes them.
create table if not exists product_questions (
  id uuid primary key,
  product_id varchar(191) not null references products(id) on delete cascade,
  account_id uuid references accounts(id) on delete set null,
  question varchar(500) not null,
  answer varchar(2000) not null default '',
  status varchar(12) not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index if not exists product_questions_product on product_questions (product_id, status, created_at desc);
create index if not exists product_questions_status on product_questions (status, created_at desc);
create index if not exists product_questions_account on product_questions (account_id, status);

commit;
