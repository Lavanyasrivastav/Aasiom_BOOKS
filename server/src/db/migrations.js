/** Ordered, append-only migrations. PRAGMA user_version tracks how many have been applied. */
export const migrations = [
  `CREATE TABLE users (
     id            TEXT PRIMARY KEY,
     email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
     name          TEXT NOT NULL,
     password_hash TEXT NOT NULL,
     created_at    INTEGER NOT NULL
   );
   CREATE TABLE workspaces (
     id         TEXT PRIMARY KEY,
     user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
     name       TEXT NOT NULL,
     currency   TEXT NOT NULL DEFAULT 'INR',
     kind       TEXT NOT NULL DEFAULT 'business',
     color      TEXT NOT NULL DEFAULT '#7c5cff',
     settings   TEXT NOT NULL DEFAULT '{}',
     timer      TEXT,
     created_at INTEGER NOT NULL
   );
   CREATE INDEX idx_workspaces_user ON workspaces(user_id);
   CREATE TABLE records (
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     collection   TEXT NOT NULL,
     id           TEXT NOT NULL,
     data         TEXT NOT NULL,
     updated_at   INTEGER NOT NULL,
     PRIMARY KEY (workspace_id, collection, id)
   ) WITHOUT ROWID;
   CREATE INDEX idx_records_ws_col ON records(workspace_id, collection);`,
  `CREATE TABLE files (
     id           TEXT PRIMARY KEY,
     workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
     name         TEXT NOT NULL,
     mime         TEXT NOT NULL,
     size         INTEGER NOT NULL,
     owner_type   TEXT NOT NULL DEFAULT 'library',
     owner_id     TEXT NOT NULL DEFAULT '',
     data         BLOB NOT NULL,
     created_at   INTEGER NOT NULL
   );
   CREATE INDEX idx_files_ws ON files(workspace_id, owner_type, owner_id);`,
];
