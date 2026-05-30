-- ============================================================
-- TaskPoint 멀티플레이어 DB 스키마
-- Supabase SQL Editor에서 실행하세요
-- ============================================================

-- UUID 확장
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ── USERS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  username      VARCHAR(50) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at    TIMESTAMPTZ DEFAULT NOW()
);

-- ── ROOMS ────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS rooms (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code       VARCHAR(6) UNIQUE NOT NULL,
  name       VARCHAR(100) NOT NULL,
  host_id    UUID REFERENCES users(id) ON DELETE SET NULL,
  settings   JSONB DEFAULT '{
    "pointPerTask": 100,
    "pointPenalty": 50,
    "pointDeclareBonus": 20,
    "pointPerfectBonus": 50,
    "morningDeadline": "09:00",
    "eveningDeadline": "22:00"
  }'::jsonb,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ── ROOM MEMBERS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS room_members (
  room_id   UUID REFERENCES rooms(id) ON DELETE CASCADE,
  user_id   UUID REFERENCES users(id) ON DELETE CASCADE,
  joined_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (room_id, user_id)
);

-- ── DAILY RECORDS ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS daily_records (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id               UUID REFERENCES users(id) ON DELETE CASCADE,
  room_id               UUID REFERENCES rooms(id) ON DELETE CASCADE,
  date                  DATE NOT NULL,
  tasks                 JSONB DEFAULT '[]'::jsonb,
  declared              BOOLEAN DEFAULT FALSE,
  declare_bonus_applied BOOLEAN DEFAULT FALSE,
  perfect_bonus_applied BOOLEAN DEFAULT FALSE,
  UNIQUE(user_id, room_id, date)
);

-- ── USER STATS (방별 포인트/스트릭) ─────────────────────────
CREATE TABLE IF NOT EXISTS user_stats (
  user_id         UUID REFERENCES users(id) ON DELETE CASCADE,
  room_id         UUID REFERENCES rooms(id) ON DELETE CASCADE,
  total_points    INTEGER DEFAULT 0,
  streak          INTEGER DEFAULT 0,
  last_streak_date DATE,
  PRIMARY KEY (user_id, room_id)
);

-- ── CUSTOM EMOJIS ─────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS custom_emojis (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id    UUID REFERENCES users(id) ON DELETE CASCADE,
  emoji      TEXT NOT NULL,
  label      VARCHAR(50) NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ── RPC: 포인트 증감 (음수 방지) ─────────────────────────────
CREATE OR REPLACE FUNCTION increment_points(
  p_user_id UUID,
  p_room_id UUID,
  p_amount  INTEGER
)
RETURNS void AS $$
BEGIN
  UPDATE user_stats
  SET total_points = GREATEST(0, total_points + p_amount)
  WHERE user_id = p_user_id AND room_id = p_room_id;
END;
$$ LANGUAGE plpgsql;

-- ── RLS 비활성화 (Service Role Key 사용) ─────────────────────
ALTER TABLE users DISABLE ROW LEVEL SECURITY;
ALTER TABLE rooms DISABLE ROW LEVEL SECURITY;
ALTER TABLE room_members DISABLE ROW LEVEL SECURITY;
ALTER TABLE daily_records DISABLE ROW LEVEL SECURITY;
ALTER TABLE user_stats DISABLE ROW LEVEL SECURITY;
ALTER TABLE custom_emojis DISABLE ROW LEVEL SECURITY;
