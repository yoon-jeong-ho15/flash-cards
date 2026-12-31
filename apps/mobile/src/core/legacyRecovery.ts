import type { Database } from './accountStorage';
import { unreadable } from './legacySnapshot';

/**
 * Reads a value of Android's AsyncStorage database in parts, for one too large to be read at once.
 * SQL counts code points, not JavaScript's string length, so a part never ends inside an emoji.
 * Null if there is no such key.
 */
export async function readLargeValue(db: Pick<Database, 'all'>, key: string, chunk = 500_000): Promise<string | null> {
  const [row] = await db.all<{ length: number }>('SELECT length(value) AS length FROM catalystLocalStorage WHERE key = ?', [key]);
  if (!row) return null;
  let value = '';
  for (let start = 1; start <= row.length; start += chunk) {
    const [part] = await db.all<{ text: string; length: number }>(
      'SELECT substr(value, ?, ?) AS text, length(value) AS length FROM catalystLocalStorage WHERE key = ?', [start, chunk, key]);
    // Parts of two different values must not be joined.
    if (!part || part.length !== row.length) throw new Error(unreadable);
    value += part.text;
  }
  return value;
}
