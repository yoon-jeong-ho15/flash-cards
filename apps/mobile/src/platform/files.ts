import { Directory, File, Paths } from 'expo-file-system';
import type { FilePort } from '../core/imageFiles';

const folder = new Directory(Paths.document, 'card-images');
const at = (path: string) => new File(folder, path);
const withParent = (path: string) => {
  const file = at(path);
  file.parentDirectory.create({ intermediates: true, idempotent: true });
  return file;
};

export const filePort: FilePort = {
  root: folder.uri.replace(/\/+$/, ''),
  async write(path, bytes) {
    const file = withParent(path);
    await file.write(bytes);
    // Android writes once and ignores how much was taken, as on a full disk.
    if (file.size !== bytes.length) throw new Error('파일을 저장하지 못했습니다.');
  },
  copy: (fromUri, path) => new File(fromUri).copy(withParent(path)),
  // Rejects if the target exists, on both platforms.
  move: (from, to) => at(from).move(withParent(to)),
  read: path => at(path).bytes(),
  readBase64: path => at(path).base64(),
  exists: async path => at(path).exists,
  size: async path => at(path).size,
  remove: async path => at(path).delete(),
  async list(dir) {
    const directory = new Directory(folder, dir);
    if (!directory.exists) return [];
    // A file of unknown age counts as new, so it is not cleaned.
    return directory.list().filter(entry => entry instanceof File).map(file => ({ name: file.name, modified: file.modificationTime ?? Date.now(), size: file.size }));
  },
};
