// Firebase publishes this function in its React Native runtime but omits it from
// the firebase/auth wrapper's shared declaration entry point.
import 'firebase/auth';
import type { Persistence } from 'firebase/auth';
import type { KeyValueStorage } from '../core/appearance';
declare module 'firebase/auth' { export function getReactNativePersistence(storage: KeyValueStorage): Persistence; }
