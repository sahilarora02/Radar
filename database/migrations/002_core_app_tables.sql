-- OTP, synced contacts, friendships (safe if already created via schema.sql)

CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TABLE IF NOT EXISTS otp_codes (
  phone_e164 TEXT NOT NULL,
  code       TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (phone_e164)
);

CREATE TABLE IF NOT EXISTS user_contacts (
  id         BIGSERIAL PRIMARY KEY,
  user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  phone_e164 TEXT NOT NULL,
  name       TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, phone_e164)
);

CREATE INDEX IF NOT EXISTS idx_user_contacts_user ON user_contacts (user_id);

CREATE TABLE IF NOT EXISTS friendships (
  user_id               BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  friend_id             BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status                TEXT NOT NULL CHECK (status IN ('pending', 'accepted')),
  initiated_by          BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  nearby_alert_enabled  BOOLEAN NOT NULL DEFAULT TRUE,
  share_location        BOOLEAN NOT NULL DEFAULT TRUE,
  last_notified_at      TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, friend_id),
  CHECK (user_id <> friend_id)
);

CREATE INDEX IF NOT EXISTS idx_friendships_friend ON friendships (friend_id);
CREATE INDEX IF NOT EXISTS idx_friendships_status ON friendships (user_id, status);
