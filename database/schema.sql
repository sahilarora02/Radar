-- Friend Radar — fresh install: run this whole file on PostgreSQL + PostGIS (Neon: CREATE EXTENSION postgis;).
-- Existing DB: run `npm run migrate` in /backend (migrations 001 → 002) or paste migrations/*.sql in Neon SQL editor in order.

CREATE EXTENSION IF NOT EXISTS postgis;

-- App users
CREATE TABLE IF NOT EXISTS users (
  id              BIGSERIAL PRIMARY KEY,
  phone_e164      TEXT NOT NULL UNIQUE,
  name            TEXT NOT NULL DEFAULT '',
  expo_push_token TEXT,
  onboarding_done BOOLEAN NOT NULL DEFAULT FALSE,
  location        geography(POINT, 4326),
  location_updated_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_users_phone ON users (phone_e164);

-- OTP (dev: codes logged; production: plug Twilio)
CREATE TABLE IF NOT EXISTS otp_codes (
  phone_e164 TEXT NOT NULL,
  code       TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (phone_e164)
);

-- Synced device contacts (per user)
CREATE TABLE IF NOT EXISTS user_contacts (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL,
  name       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, phone_e164)
);

CREATE INDEX IF NOT EXISTS idx_user_contacts_user ON user_contacts (user_id);

-- Friend links: mutual consent via status
CREATE TABLE IF NOT EXISTS friendships (
  user_id               BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status                TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  initiated_by          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nearby_alert_enabled  BOOLEAN NOT NULL DEFAULT TRUE,
  share_location        BOOLEAN NOT NULL DEFAULT TRUE,
  last_notified_at      TIMESTAMPTZ,
  last_auto_ping_at   TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships (friend_id);
CREATE INDEX IF NOT EXISTS idx_friendships_status ON friendships (user_id, status);

-- Spatial index on user locations (geography)
CREATE INDEX IF NOT EXISTS idx_users_location ON users USING GIST (location);
