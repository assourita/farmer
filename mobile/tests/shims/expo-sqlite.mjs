// expo-sqlite remplacé par node:sqlite (base en mémoire) pour les tests.
import { DatabaseSync } from 'node:sqlite';

export async function openDatabaseAsync() {
  const db = new DatabaseSync(':memory:');
  return {
    async execAsync(sql) {
      db.exec(sql.replace(/PRAGMA journal_mode = WAL;/, ''));
    },
    async runAsync(sql, ...args) {
      return db.prepare(sql).run(...args);
    },
    async getAllAsync(sql, ...args) {
      return db.prepare(sql).all(...args);
    },
    async getFirstAsync(sql, ...args) {
      return db.prepare(sql).get(...args) ?? null;
    },
  };
}
