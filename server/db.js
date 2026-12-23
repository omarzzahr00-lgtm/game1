// Guest accounts and statistics in SQLite (built into Node). The device keeps a secret token.
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const hash = (t) => createHash('sha256').update(t).digest('hex');

export function openDb(path) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(`CREATE TABLE IF NOT EXISTS accounts(
    token_hash TEXT PRIMARY KEY, name TEXT NOT NULL, games INTEGER DEFAULT 0,
    survived INTEGER DEFAULT 0, hits INTEGER DEFAULT 0, holds INTEGER DEFAULT 0, created INTEGER)`);
  const find = db.prepare('SELECT name,games,survived,hits,holds FROM accounts WHERE token_hash=?');
  const insert = db.prepare('INSERT INTO accounts(token_hash,name,created) VALUES(?,?,?)');
  const rename = db.prepare('UPDATE accounts SET name=? WHERE token_hash=?');
  const record = db.prepare('UPDATE accounts SET games=games+1, survived=survived+?, hits=hits+?, holds=holds+? WHERE token_hash=?');
  return {
    login(token, name) {
      if (typeof token === 'string' && token.length === 48 && find.get(hash(token))) {
        rename.run(name, hash(token));
      } else {
        token = randomBytes(24).toString('hex');
        insert.run(hash(token), name, Date.now());
      }
      return { token, stats: { ...find.get(hash(token)) } };
    },
    record(token, r) { record.run(r.survived ? 1 : 0, r.hits, r.holds, hash(token)); },
    stats(token) { return { ...find.get(hash(token)) }; },
    close() { db.close(); },
  };
}
