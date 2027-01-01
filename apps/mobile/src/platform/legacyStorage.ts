import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';
import { readLargeValue, withRecovery } from '../core/legacyRecovery';
import { databasePort } from './database';

const name = 'RKStorage';

/** An app closed during a recovery leaves its copy behind. */
function deleteOldCopies() {
  const attempt = (work: () => void) => {
    try { work(); } catch (error) { console.warn('Failed to delete an old copy of the old storage', error); }
  };
  attempt(() => {
    for (const entry of Paths.cache.list()) {
      if (entry instanceof Directory && entry.name.startsWith('legacy-')) attempt(() => entry.delete());
    }
  });
}

/** Reads from a copy: two SQLite libraries must not have AsyncStorage's own database open at once. */
async function readFromCopy(key: string): Promise<string | null> {
  const databases = new Directory(Paths.document.parentDirectory, 'databases');
  const copy = new Directory(Paths.cache, `legacy-${randomUUID()}`);
  deleteOldCopies();
  try {
    copy.create();
    for (const file of [name, `${name}-wal`, `${name}-journal`].map(part => new File(databases, part))) {
      if (file.exists) await file.copy(new File(copy, file.name));
    }
    const db = await openDatabaseAsync(name, {}, decodeURIComponent(copy.uri.replace(/^file:\/\//, '')));
    try {
      const [check] = await db.getAllAsync<{ quick_check: string }>('PRAGMA quick_check');
      if (check?.quick_check !== 'ok') throw new Error(`quick_check: ${check?.quick_check}`);
      return await readLargeValue(databasePort(db), key);
    } finally { await db.closeAsync(); }
  } finally {
    try { if (copy.exists) copy.delete(); }
    catch (error) { console.warn('Failed to delete the copy of the old storage', error); }
  }
}

/** Android stores a value of several MB but then fails to return it in one row. */
export const legacyStorage = withRecovery(AsyncStorage, Platform.OS === 'android' ? readFromCopy : undefined);
