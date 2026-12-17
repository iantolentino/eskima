-- Eskima example 2: MVP
-- An online shop at launch: 8 tables. Mostly sound, with the kind of shortcuts
-- an MVP takes under time pressure (money as FLOAT, a date stored as text,
-- a key type that does not match, a log table with no primary key).
-- Dialect: PostgreSQL

CREATE TABLE users (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(200) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE addresses (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  line1 VARCHAR(255) NOT NULL,
  city VARCHAR(120) NOT NULL,
  country_code CHAR(2) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_addresses_user_id ON addresses (user_id);
CREATE TABLE categories (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  parent_id BIGINT REFERENCES categories(id) ON DELETE SET NULL,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL
);
CREATE TABLE products (
  id SERIAL PRIMARY KEY,
  category_id BIGINT REFERENCES categories(id),
  sku VARCHAR(64) NOT NULL,
  name VARCHAR(255) NOT NULL,
  price FLOAT NOT NULL,
  tag_ids TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE orders (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  shipping_address_id BIGINT REFERENCES addresses(id),
  status VARCHAR(20) NOT NULL DEFAULT 'pending',
  total NUMERIC(19,4) NOT NULL,
  placed_at VARCHAR(30),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE order_items (
  order_id BIGINT NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id INT NOT NULL REFERENCES products(id),
  qty INT NOT NULL CHECK (qty > 0),
  unit_price NUMERIC(19,4) NOT NULL,
  PRIMARY KEY (order_id, product_id)
);
CREATE TABLE payments (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  provider_ref VARCHAR(100) NOT NULL,
  amount NUMERIC(19,4) NOT NULL,
  coupon_id BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE audit_log (
  action VARCHAR(50),
  payload JSONB,
  "user" VARCHAR(100)
);
