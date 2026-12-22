/**
 * Strategy guides (docs/design/guides.md): scans of guides, each tied to the games it covers. They're kept in Leaves'
 * database, in their own tables, so a guide never counts as a magazine.
 *
 * guides: one row a file. `consoles` is a JSON list of console keys; `general` is 1 for a book of tips on many games,
 * which isn't waiting for a game; `fingerprint` is its pages' (pagesFingerprint), to know a file that was moved.
 *
 * guide_games: the games a guide covers, one row a game, so the owner's answer (source 'owner') takes the place of what
 * the name said (source 'name'). A game the owner said no to stays as 'refused', so a rescan can't bring it back.
 */
export const GUIDE_SCHEMA = `
CREATE TABLE IF NOT EXISTS guides (
  id INTEGER PRIMARY KEY, path TEXT NOT NULL UNIQUE, file_size INTEGER NOT NULL, file_mtime INTEGER NOT NULL, fingerprint TEXT,
  title TEXT NOT NULL, publisher TEXT, year INTEGER, consoles TEXT NOT NULL DEFAULT '[]', general INTEGER NOT NULL DEFAULT 0,
  pages INTEGER NOT NULL DEFAULT 0, problem TEXT, updated_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS guides_fingerprint ON guides(fingerprint);
CREATE TABLE IF NOT EXISTS guide_games (
  guide_id INTEGER NOT NULL REFERENCES guides(id) ON DELETE CASCADE, title_key TEXT NOT NULL, title TEXT NOT NULL,
  source TEXT NOT NULL, state TEXT NOT NULL, PRIMARY KEY (guide_id, title_key)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS guide_games_title ON guide_games(title_key, state);
`;
