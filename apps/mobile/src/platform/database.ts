import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import type { Database } from '../core/accountStorage';

export const databasePort = (db: SQLiteDatabase): Database => ({
  exec: sql => db.execAsync(sql),
  run: async (sql, params) => { await db.runAsync(sql, params); },
  all: <T>(sql: string, params: Array<string | number> = []) => db.getAllAsync<T>(sql, params),
  // withTransactionAsync rolls back and rejects when the work or the COMMIT fails, but returns nothing.
  async transaction<T>(work: () => Promise<T>) {
    let result: { value: T } | undefined;
    await db.withTransactionAsync(async () => { result = { value: await work() }; });
    return result!.value;
  },
});
export const openDatabase = async () => databasePort(await openDatabaseAsync('flashcards.db'));
