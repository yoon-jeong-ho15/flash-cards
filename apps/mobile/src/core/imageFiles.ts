import { localImageName, localImageRef } from './localImages';

/** Paths are relative to root. */
export interface FilePort {
  root: string; // file:// address without a trailing slash
  write(path: string, bytes: Uint8Array): Promise<void>; // creates parent folders
  copy(fromUri: string, path: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  read(path: string): Promise<Uint8Array>;
  readBase64(path: string): Promise<string>;
  exists(path: string): Promise<boolean>;
  size(path: string): Promise<number>; // of an existing file
  remove(path: string): Promise<void>;
  list(dir: string): Promise<Array<{ name: string; modified: number; size: number }>>; // [] without the folder
}
export interface ImageFiles {
  saveDataUrl(uid: string | undefined, dataUrl: string): Promise<string | null>; // null: unsupported or broken
  saveFile(uid: string | undefined, uri: string): Promise<string>; // a JPEG file
  uri(uid: string | undefined, name: string): string;
  owns(uri: string): boolean;
  readDataUrl(uid: string | undefined, name: string): Promise<string | null>; // null: no such file, or an empty one
  names(uid: string | undefined): Promise<Set<string>>; // the files there are, without empty ones
  clean(uid: string | undefined, keep: ReadonlySet<string>): Promise<void>;
}

const dataImage = /^data:image\/(png|jpe?g|gif|webp);base64,([a-z0-9+/=\s]+)$/i;
const grace = 24 * 60 * 60 * 1000;
// No "%", which file:// readers decode. "_" is escaped too, so two uids never share a folder.
const escape = (char: string) => `_${char.charCodeAt(0).toString(16).padStart(4, '0')}`;
const folder = (uid: string | undefined) => uid ? `user-${uid.replace(/[^A-Za-z0-9-]/g, escape)}` : 'guest';
const temporary = (stem: string) => `${stem}.${Math.random().toString(36).slice(2)}.tmp`;

function decode(base64: string): Uint8Array | null {
  try {
    const bytes = Uint8Array.from(atob(base64.replace(/\s/g, '')), char => char.charCodeAt(0));
    return bytes.length ? bytes : null;
  } catch { return null; }
}

export function createImageFiles(port: FilePort, sha256: (bytes: Uint8Array) => Promise<string>, now: () => number = Date.now): ImageFiles {
  const discard = (path: string) => port.remove(path).catch(() => {});
  // Checking, removing and moving final files takes several steps, which must not mix with those of another call.
  // Functions run by `serial` may not call it themselves, or they would wait for themselves.
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(job: () => Promise<T>): Promise<T> => {
    const result = queue.then(job);
    queue = result.catch(() => {});
    return result;
  };
  /** A power loss can leave an empty or partial file under the final name. The port may report size 0 on an error, so only reading proves damage. */
  const intact = async (path: string, size: number) =>
    await port.exists(path) && (await port.size(path) === size || (await port.read(path)).length === size);
  /** Gives a written temporary file its final name. A file already there with the same size has the same contents. */
  const settle = (temp: string, path: string, size: number) => serial(async () => {
    if (await intact(path, size)) return discard(temp);
    if (await port.exists(path)) await port.remove(path); // a move does not replace it
    try { await port.move(temp, path); }
    catch (error) {
      if (!await intact(path, size)) throw error;
      await discard(temp);
    }
  });
  return {
    async saveDataUrl(uid, dataUrl) {
      const match = dataUrl.match(dataImage);
      const bytes = match && decode(match[2]);
      if (!match || !bytes) return null;
      const name = `${await sha256(bytes)}.${match[1].toLowerCase().replace('jpeg', 'jpg')}`;
      const path = `${folder(uid)}/${name}`;
      if (!await serial(() => intact(path, bytes.length))) {
        const temp = temporary(path);
        try {
          await port.write(temp, bytes);
          await settle(temp, path, bytes.length);
        } catch (error) { await discard(temp); throw error; }
      }
      return localImageRef(name);
    },
    async saveFile(uid, uri) {
      // The name is known only after hashing our own copy.
      const temp = temporary(`${folder(uid)}/upload`);
      try {
        await port.copy(uri, temp);
        const bytes = await port.read(temp);
        const name = `${await sha256(bytes)}.jpg`;
        await settle(temp, `${folder(uid)}/${name}`, bytes.length);
        return localImageRef(name);
      } catch (error) { await discard(temp); throw error; }
    },
    uri(uid, name) {
      if (localImageName(localImageRef(name)) === null) throw new Error('잘못된 이미지 이름입니다.');
      return `${port.root}/${folder(uid)}/${name}`;
    },
    owns(uri) {
      if (!uri.startsWith(`${port.root}/`)) return false;
      try { return !decodeURIComponent(uri.slice(port.root.length + 1)).split('/').includes('..'); }
      catch { return false; }
    },
    async readDataUrl(uid, name) {
      if (localImageName(localImageRef(name)) === null) return null;
      const path = `${folder(uid)}/${name}`;
      if (!await port.exists(path)) return null;
      const data = await port.readBase64(path);
      if (!data) return null;
      const extension = name.slice(name.lastIndexOf('.') + 1);
      return `data:image/${extension === 'jpg' ? 'jpeg' : extension};base64,${data}`;
    },
    async names(uid) {
      const dir = folder(uid);
      const present = await Promise.all((await port.list(dir)).map(async ({ name, size }) =>
        size > 0 || await port.read(`${dir}/${name}`).then(bytes => bytes.length > 0, () => true) ? [name] : []));
      return new Set(present.flat());
    },
    clean: (uid, keep) => serial(async () => {
      const dir = folder(uid);
      const old = (await port.list(dir)).filter(file => !keep.has(file.name) && now() - file.modified > grace);
      const results = await Promise.allSettled(old.map(file => port.remove(`${dir}/${file.name}`)));
      for (const result of results) if (result.status === 'rejected') throw result.reason;
    }),
  };
}
