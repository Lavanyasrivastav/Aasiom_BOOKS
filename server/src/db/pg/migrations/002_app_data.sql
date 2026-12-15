-- 002_app_data.sql — accounts, workspaces, client records and attachments (PostgreSQL).
-- Business records keep their client JSON shape in jsonb; accounting truth lives in the ledger tables (001).

CREATE TABLE users (
  id            text PRIMARY KEY,
  email         text NOT NULL UNIQUE CHECK (email = lower(email)),
  name          text NOT NULL,
  password_hash text NOT NULL,
  created_at    bigint NOT NULL
);

CREATE TABLE workspaces (
  id          text PRIMARY KEY,
  user_id     text NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        text NOT NULL,
  currency    char(3) NOT NULL DEFAULT 'INR',
  kind        text NOT NULL DEFAULT 'business',
  color       text NOT NULL DEFAULT '#7c5cff',
  settings    jsonb NOT NULL DEFAULT '{}'::jsonb,
  timer       jsonb,
  created_at  bigint NOT NULL
);
CREATE INDEX workspaces_user ON workspaces(user_id);

CREATE TABLE records (
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  collection   text NOT NULL,
  id           text NOT NULL,
  data         jsonb NOT NULL,
  updated_at   bigint NOT NULL,
  PRIMARY KEY (workspace_id, collection, id)
);

CREATE TABLE files (
  id           text PRIMARY KEY,
  workspace_id text NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  name         text NOT NULL,
  mime         text NOT NULL,
  size         bigint NOT NULL,
  owner_type   text NOT NULL DEFAULT 'library',
  owner_id     text NOT NULL DEFAULT '',
  data         bytea NOT NULL,
  created_at   bigint NOT NULL
);
CREATE INDEX files_ws_owner ON files(workspace_id, owner_type, owner_id);
