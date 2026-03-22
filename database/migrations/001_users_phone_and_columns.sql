-- Run once on an existing DB that has `users` but not the Friend Radar phone-auth columns.
-- (CREATE TABLE IF NOT EXISTS in schema.sql does not add new columns to old tables.)
-- If `users` does not exist yet, run database/schema.sql first (fresh install).

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'users'
  ) THEN
    RAISE EXCEPTION 'Table public.users does not exist. Run database/schema.sql first, then re-run migrations.';
  END IF;
END $$;

CREATE EXTENSION IF NOT EXISTS postgis;

-- phone_e164 (required for login)
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone_e164 TEXT;
UPDATE users SET phone_e164 = '+legacy-' || id::text WHERE phone_e164 IS NULL OR trim(phone_e164) = '';
ALTER TABLE users ALTER COLUMN phone_e164 SET NOT NULL;
DROP INDEX IF EXISTS idx_users_phone_e164;
CREATE UNIQUE INDEX idx_users_phone_e164 ON users (phone_e164);

-- other app columns
ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_done BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS expo_push_token TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS location_updated_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

-- location: add geography if missing; if you already have geometry(location), convert below
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'location'
  ) THEN
    ALTER TABLE users ADD COLUMN location geography(POINT, 4326);
  END IF;
END $$;

-- Optional: convert legacy geometry column to geography (uncomment if location exists as geometry)
-- ALTER TABLE users
--   ALTER COLUMN location TYPE geography(POINT, 4326)
--   USING (CASE WHEN location IS NULL THEN NULL ELSE location::geography END);

CREATE INDEX IF NOT EXISTS idx_users_location ON users USING GIST (location);
