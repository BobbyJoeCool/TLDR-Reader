-- Users allowed into the app. Cloudflare Access decides who can reach the
-- hostname; this table decides who can use the app (see server/users.ts).
CREATE TABLE users (
  id           SERIAL PRIMARY KEY,
  email        TEXT NOT NULL UNIQUE CHECK (email = lower(email)),
  display_name TEXT,
  role         TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
  status       TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'disabled')),
  invited_by   INTEGER REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen_at TIMESTAMPTZ
);

-- Reading list (flagged articles).
CREATE TABLE flagged (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url        TEXT NOT NULL,
  title      TEXT NOT NULL,
  summary    TEXT,
  edition    TEXT,
  date       DATE,
  day        TEXT,
  is_read    BOOLEAN NOT NULL DEFAULT false,
  flagged_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, url)
);

-- Saved (starred) articles.
CREATE TABLE saved (
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  url      TEXT NOT NULL,
  title    TEXT NOT NULL,
  summary  TEXT,
  edition  TEXT,
  date     DATE,
  saved_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, url)
);
