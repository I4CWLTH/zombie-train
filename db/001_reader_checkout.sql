CREATE TABLE IF NOT EXISTS reader_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9][a-z0-9_-]{2,31}$'),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS reader_sessions (
  token_hash text PRIMARY KEY,
  account_id uuid NOT NULL REFERENCES reader_accounts(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS sandbox_purchases (
  account_id uuid PRIMARY KEY REFERENCES reader_accounts(id) ON DELETE RESTRICT,
  reference uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  amount numeric(8,2) NOT NULL CHECK (amount > 0),
  currency char(3) NOT NULL CHECK (currency = 'USD'),
  paypal_order_id text UNIQUE,
  approval_url text,
  capture_id text UNIQUE,
  captured_at timestamptz,
  CHECK ((capture_id IS NULL) = (captured_at IS NULL))
);
