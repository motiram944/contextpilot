-- ContextPilot SQLite Database Schema

CREATE TABLE IF NOT EXISTS files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  path TEXT UNIQUE NOT NULL,
  relative_path TEXT NOT NULL,
  language TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  hash TEXT NOT NULL,
  mtime_ms INTEGER NOT NULL,
  package_name TEXT,
  is_test INTEGER NOT NULL DEFAULT 0,
  ast_summary TEXT,
  indexed_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS symbols (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  line_start INTEGER NOT NULL,
  line_end INTEGER NOT NULL,
  is_exported INTEGER NOT NULL DEFAULT 0,
  signature TEXT,
  docstring TEXT
);

CREATE TABLE IF NOT EXISTS imports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  imported_symbol TEXT NOT NULL,
  source_module TEXT NOT NULL,
  resolved_file_id INTEGER REFERENCES files(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS exports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  symbol_name TEXT NOT NULL,
  is_default INTEGER NOT NULL DEFAULT 0,
  line_number INTEGER
);

CREATE TABLE IF NOT EXISTS symbol_references (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  symbol_name TEXT NOT NULL,
  line_number INTEGER
);

CREATE TABLE IF NOT EXISTS dependency_edges (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  target_file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  edge_type TEXT NOT NULL,
  weight REAL NOT NULL DEFAULT 1.0,
  UNIQUE(source_file_id, target_file_id, edge_type)
);

CREATE TABLE IF NOT EXISTS git_activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  commit_hash TEXT,
  author TEXT,
  commit_time_ms INTEGER,
  change_type TEXT
);

CREATE TABLE IF NOT EXISTS metadata (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS feedback_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  prompt TEXT NOT NULL,
  predicted_files TEXT NOT NULL,
  actual_files TEXT,
  created_at INTEGER NOT NULL
);

-- Fast B-Tree Indexes for sub-millisecond retrieval
CREATE INDEX IF NOT EXISTS idx_files_relpath ON files(relative_path);
CREATE INDEX IF NOT EXISTS idx_files_package ON files(package_name);
CREATE INDEX IF NOT EXISTS idx_files_istest ON files(is_test);
CREATE INDEX IF NOT EXISTS idx_symbols_name ON symbols(name);
CREATE INDEX IF NOT EXISTS idx_symbols_file ON symbols(file_id);
CREATE INDEX IF NOT EXISTS idx_symbols_kind ON symbols(kind);
CREATE INDEX IF NOT EXISTS idx_imports_file ON imports(file_id);
CREATE INDEX IF NOT EXISTS idx_imports_module ON imports(source_module);
CREATE INDEX IF NOT EXISTS idx_exports_name ON exports(symbol_name);
CREATE INDEX IF NOT EXISTS idx_exports_file ON exports(file_id);
CREATE INDEX IF NOT EXISTS idx_dep_source ON dependency_edges(source_file_id);
CREATE INDEX IF NOT EXISTS idx_dep_target ON dependency_edges(target_file_id);
CREATE INDEX IF NOT EXISTS idx_git_file ON git_activity(file_id);
