import { randomUUID } from 'expo-crypto';
import { useSyncExternalStore } from 'react';
import { createAccountStorage } from '../core/accountStorage';
import { createImageFiles } from '../core/imageFiles';
import { FlashcardStore } from '../core/store';
import { cloud, sha256 } from './cloud';
import { openDatabase } from './database';
import { filePort } from './files';
import { legacyStorage } from './legacyStorage';

const images = createImageFiles(filePort, sha256);
export const store = new FlashcardStore(createAccountStorage({ open: openDatabase, images, legacy: legacyStorage }), images, cloud, randomUUID);
export const useStore = () => useSyncExternalStore(store.subscribe, store.getState, store.getState);
