import type { Database, LegacySource } from './accountStorage';
import { unreadable } from './legacySnapshot';

const parts = `
WITH RECURSIVE parts(start) AS (
  SELECT 1
  UNION ALL
  SELECT start + ? FROM parts WHERE start + ? <= (SELECT length(value) FROM catalystLocalStorage WHERE key = ?)
)
SELECT substr(value, start, ?) AS text, length(value) AS length
FROM parts CROSS JOIN catalystLocalStorage WHERE key = ? ORDER BY start`;

/**
 * Reads a value of Android's AsyncStorage database as rows of at most `chunk` characters, for one too large for a
 * single row. One statement returns them all, so they belong to the same version of the value.
 * SQL counts code points, not JavaScript's string length, so a part never ends inside an emoji.
 * Null if there is no such key.
 */
export async function readLargeValue(db: Pick<Database, 'all'>, key: string, chunk = 500_000): Promise<string | null> {
  const rows = await db.all<{ text: string; length: number }>(parts, [chunk, chunk, key, chunk, key]);
  if (!rows.length) return null;
  const value = rows.map(row => row.text).join('');
  let length = 0;
  for (const _ of value) length++;
  if (length !== rows[0].length) throw new Error(unreadable);
  return value;
}

/** `storage`, with `recover` for a value it has but fails to return. Without a recovered value the first error stands. */
export const withRecovery = (storage: LegacySource, recover?: (key: string) => Promise<string | null>): LegacySource => ({
  getAllKeys: () => storage.getAllKeys(),
  async getItem(key) {
    try { return await storage.getItem(key); }
    catch (error) {
      const value = await recover?.(key).catch(reason => {
        console.warn('Failed to recover an old value', reason);
        return null;
      });
      // Null would start the account empty, but a missing key is no error in the first place.
      if (value == null) throw error;
      return value;
    }
  },
});
