const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs/promises');
const { pathToFileURL, fileURLToPath } = require('node:url');
const { load, nodeFiles } = require('./helpers.cjs');

const { createImageFiles } = load('core/imageFiles.ts');
const { localImageRef, localImageName, cardImageUrls, externalizeCard, hasDataImages } = load('core/localImages.ts');

const abc = 'data:image/jpeg;base64,YWJj';
const name = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad.jpg';
const hour = 60 * 60 * 1000;
const sha256 = async bytes => createHash('sha256').update(bytes).digest('hex');
const setup = now => { const port = nodeFiles(); return { port, images: createImageFiles(port, sha256, now) }; };
const names = async (port, dir) => (await port.list(dir)).map(file => file.name).sort();

test('the same picture is stored once and read back as the same data URL', async () => {
  const { port, images } = setup();
  assert.equal(await images.saveDataUrl('a', abc), `local-image:${name}`);
  assert.equal(await images.saveDataUrl('a', abc), `local-image:${name}`);
  assert.equal(await images.saveDataUrl('a', abc.replace('jpeg', 'jpg')), `local-image:${name}`);
  assert.deepEqual(await names(port, 'user-a'), [name]);
  assert.equal(await images.readDataUrl('a', name), abc);
  assert.equal(await images.readDataUrl(undefined, name), null);
  await images.saveDataUrl(undefined, abc);
  assert.deepEqual(await names(port, 'guest'), [name]);
});

test('unsupported or broken data URLs create no file', async () => {
  const { port, images } = setup();
  for (const url of ['data:image/svg+xml;base64,YWJj', 'data:image/png;base64,%%%', 'data:image/png;base64,a', 'data:image/png;base64,  ']) {
    assert.equal(await images.saveDataUrl('a', url), null, url);
  }
  assert.deepEqual(await fs.readdir(port.dir), []);
});

test('a failed write or move rejects and leaves no file', async () => {
  for (const step of ['write', 'move']) {
    const port = nodeFiles();
    // The failing write still leaves part of the file behind.
    const fail = async (...args) => {
      if (step === 'write') await port.write(args[0], args[1].slice(0, 1));
      throw new Error('disk full');
    };
    const images = createImageFiles({ ...port, [step]: fail }, sha256);
    await assert.rejects(images.saveDataUrl('a', abc), /disk full/);
    assert.deepEqual(await names(port, 'user-a'), []);
  }
});

test('a move that loses to another save of the same picture still succeeds', async () => {
  const port = nodeFiles();
  const images = createImageFiles({ ...port, move: async (from, to) => { await port.write(to, new TextEncoder().encode('abc')); throw new Error('exists'); } }, sha256);
  assert.equal(await images.saveDataUrl('a', abc), `local-image:${name}`);
  assert.deepEqual(await names(port, 'user-a'), [name]);
});

test('an empty file counts as missing', async () => {
  const { port, images } = setup();
  await port.write(`user-a/${name}`, new Uint8Array());
  assert.equal(await images.readDataUrl('a', name), null);
  assert.deepEqual([...await images.names('a')], []);
});

/** Ways to save the picture `abc`. */
const saves = {
  saveDataUrl: images => images.saveDataUrl('a', abc),
  saveFile: async (images, port) => {
    await port.write('picked.jpg', new TextEncoder().encode('abc'));
    return images.saveFile('a', `${port.root}/picked.jpg`);
  },
};

test('saving a picture again replaces a file of the wrong size', async () => {
  for (const [way, save] of Object.entries(saves)) for (const damaged of ['', 'ab', 'abcd']) {
    const port = nodeFiles();
    // Like the device, which does not move over an existing file.
    const move = async (from, to) => { if (await port.exists(to)) throw new Error('exists'); await port.move(from, to); };
    const images = createImageFiles({ ...port, move }, sha256);
    await port.write(`user-a/${name}`, new TextEncoder().encode(damaged));
    assert.equal(await save(images, port), `local-image:${name}`);
    assert.equal(await images.readDataUrl('a', name), abc, `${way} over "${damaged}"`);
    assert.deepEqual(await names(port, 'user-a'), [name]);
  }
});

test('a file of the right size is used as it is', async () => {
  for (const save of Object.values(saves)) {
    const port = nodeFiles();
    await port.write(`user-a/${name}`, new TextEncoder().encode('abc'));
    const images = createImageFiles({ ...port, move: async () => assert.fail('moved') }, sha256);
    assert.equal(await save(images, port), `local-image:${name}`);
    assert.deepEqual(await names(port, 'user-a'), [name]);
  }
});

test('a failure after the damaged file was removed rejects and leaves no file', async () => {
  for (const save of Object.values(saves)) {
    const port = nodeFiles();
    await port.write(`user-a/${name}`, new TextEncoder().encode('ab'));
    const images = createImageFiles({ ...port, move: async () => { throw new Error('disk full'); } }, sha256);
    await assert.rejects(save(images, port), /disk full/);
    assert.deepEqual(await names(port, 'user-a'), []);
  }
});

test('a damaged file that cannot be removed rejects', async () => {
  for (const save of Object.values(saves)) {
    const port = nodeFiles();
    await port.write(`user-a/${name}`, new TextEncoder().encode('ab'));
    const remove = async file => { if (file === `user-a/${name}`) throw new Error('busy'); await port.remove(file); };
    const images = createImageFiles({ ...port, remove }, sha256);
    await assert.rejects(save(images, port), /busy/);
    assert.deepEqual(await names(port, 'user-a'), [name]);
  }
});

/** A FilePort in memory: every step takes one microtask, so overlapping calls interleave the same way each time. */
function memoryFiles(now, failingMove) {
  const files = new Map();
  let moves = 0;
  const get = file => { if (!files.has(file)) throw new Error(`missing ${file}`); return files.get(file); };
  const put = (file, text, modified = now) => { files.set(file, { bytes: new TextEncoder().encode(text), modified }); };
  return {
    files, put,
    text: file => files.has(file) ? new TextDecoder().decode(files.get(file).bytes) : null,
    root: 'file:///pictures',
    write: async (file, bytes) => { files.set(file, { bytes, modified: now }); },
    copy: async (_from, file) => put(file, 'abc'),
    move: async (from, to) => {
      if (++moves === failingMove) throw new Error('disk full');
      if (files.has(to)) throw new Error('exists');
      files.set(to, get(from)); files.delete(from);
    },
    read: async file => get(file).bytes,
    readBase64: async file => Buffer.from(get(file).bytes).toString('base64'),
    exists: async file => files.has(file),
    size: async file => get(file).bytes.length,
    remove: async file => { get(file); files.delete(file); },
    list: async dir => [...files].filter(([file]) => file.startsWith(`${dir}/`))
      .map(([file, { bytes, modified }]) => ({ name: file.slice(dir.length + 1), modified, size: bytes.length })),
  };
}
const file = `user-a/${name}`;
const overlapping = {
  dataUrl: images => images.saveDataUrl('a', abc),
  file: images => images.saveFile('a', 'file:///picked.jpg'),
};
const after = async (microtasks, work) => { for (let i = 0; i < microtasks; i++) await null; return work(); };

test('overlapping saves over a damaged file never lose the good one', async () => {
  for (const [first, second] of [['dataUrl', 'dataUrl'], ['dataUrl', 'file'], ['file', 'dataUrl']]) {
    for (const failingMove of [undefined, 1, 2]) for (let offset = 0; offset < 40; offset++) {
      const label = `${first} + ${second}, offset ${offset}, failing move ${failingMove}`;
      const port = memoryFiles(Date.now(), failingMove);
      port.put(file, 'ab');
      const images = createImageFiles(port, sha256);
      const results = await Promise.allSettled([overlapping[first](images), after(offset, () => overlapping[second](images))]);
      const failed = results.filter(({ status }) => status === 'rejected');
      assert.deepEqual(failed.map(({ reason }) => reason.message), failingMove === 1 ? ['disk full'] : [], label);
      assert.deepEqual([...port.files.keys()], [file], label);
      assert.equal(port.text(file), 'abc', label);
    }
  }
});

test('cleaning does not delete a file that a save has just replaced', async () => {
  const now = Date.now();
  for (const save of Object.values(overlapping)) for (let offset = 0; offset < 40; offset++) for (const cleanFirst of [true, false]) {
    const port = memoryFiles(now);
    port.put(file, 'ab', now - 25 * hour);
    const images = createImageFiles(port, sha256, () => now);
    const jobs = [() => images.clean('a', new Set()), () => save(images)];
    if (!cleanFirst) jobs.reverse();
    await Promise.all([jobs[0](), after(offset, jobs[1])]);
    assert.equal(port.text(file), 'abc', `offset ${offset}, clean first: ${cleanFirst}`);
  }
});

test('a good file whose size reads as 0 is neither replaced nor missing', async () => {
  for (const save of Object.values(saves)) {
    const port = nodeFiles();
    await port.write(file, new TextEncoder().encode('abc'));
    const list = async dir => (await port.list(dir)).map(entry => ({ ...entry, size: 0 }));
    const unsized = { ...port, size: async () => 0, list, move: async () => assert.fail('moved') };
    assert.equal(await save(createImageFiles(unsized, sha256), port), `local-image:${name}`);
    assert.deepEqual([...await createImageFiles(unsized, sha256).names('a')], [name]);

    const read = async path => { if (path === file) throw new Error('unreadable'); return port.read(path); };
    const unreadable = createImageFiles({ ...unsized, read }, sha256);
    await assert.rejects(save(unreadable, port), /unreadable/);
    assert.deepEqual([...await unreadable.names('a')], [name]);
    assert.deepEqual(await names(port, 'user-a'), [name]);
  }
});

test('a picture file is copied in under its hash, and a failed copy leaves nothing', async () => {
  const { port, images } = setup();
  await port.write('picked.jpg', new TextEncoder().encode('abc'));
  const source = `${port.root}/picked.jpg`;
  assert.equal(await images.saveFile('a', source), `local-image:${name}`);
  assert.equal(await images.saveFile('a', source), `local-image:${name}`);
  assert.deepEqual(await names(port, 'user-a'), [name]);
  assert.equal(await images.readDataUrl('a', name), abc);
  await assert.rejects(images.saveFile('a', pathToFileURL('/nonexistent/x.jpg').href));
  const failing = createImageFiles({ ...port, read: async () => { throw new Error('unreadable'); } }, sha256);
  await assert.rejects(failing.saveFile('b', source), /unreadable/);
  assert.deepEqual(await names(port, 'user-b'), []);
});

test('only well formed names are accepted', async () => {
  const { port, images } = setup();
  assert.equal(localImageName(localImageRef(name)), name);
  for (const bad of ['local-image:../../x.jpg', `local-image:${name.toUpperCase()}`, `local-image:${name.replace('jpg', 'svg')}`, name, `local-image:${name}/x`]) {
    assert.equal(localImageName(bad), null, bad);
  }
  await port.write('x.jpg', new Uint8Array([1]));
  assert.equal(await images.readDataUrl('a', '../x.jpg'), null);
  assert.throws(() => images.uri('a', '../x.jpg'));
});

test('an existing picture that cannot be read rejects', async () => {
  const { port, images } = setup();
  await images.saveDataUrl('a', abc);
  const failing = createImageFiles({ ...port, readBase64: async () => { throw new Error('unreadable'); } }, sha256);
  await assert.rejects(failing.readDataUrl('a', name), /unreadable/);
});

test('addresses stay inside the image folder', () => {
  const { port, images } = setup();
  for (const uid of ['a', '../b', '..', undefined]) {
    const uri = images.uri(uid, name);
    assert.ok(new URL(uri).href.startsWith(`${port.root}/`), uri);
    assert.equal(images.owns(uri), true, uri);
  }
  for (const uri of ['file:///etc/hosts', `${port.root}/../x`, `${port.root}/a/%2E%2E/%2E%2E/x`, `${port.root}-other/x`, `${port.root}/%`]) {
    assert.equal(images.owns(uri), false, uri);
  }
});

test('each account has its own folder that a file address reads literally', async () => {
  const { port, images } = setup();
  const folders = new Set();
  for (const uid of ['a', 'a_b', 'a b', '../b', '한']) {
    await images.saveDataUrl(uid, abc);
    const uri = images.uri(uid, name);
    assert.equal(decodeURIComponent(uri), uri);
    assert.equal(await fs.readFile(fileURLToPath(uri), 'utf8'), 'abc', uid);
    folders.add(uri);
  }
  assert.equal(folders.size, 5);
  assert.equal(images.uri('../b', name), `${port.root}/user-_002e_002e_002fb/${name}`);
});

test('names lists the files of one account', async () => {
  const { port, images } = setup();
  await images.saveDataUrl('a', abc);
  assert.deepEqual([...await images.names('a')], [name]);
  assert.deepEqual([...await images.names('b')], []);
  const failing = createImageFiles({ ...port, list: async () => { throw new Error('busy'); } }, sha256);
  await assert.rejects(failing.names('a'), /busy/);
});

test('clean removes only unkept files older than a day, in one account', async () => {
  const now = Date.now();
  const { port, images } = setup(() => now);
  const put = async (file, age) => {
    await port.write(file, new Uint8Array([1]));
    const time = new Date(now - age * hour);
    await fs.utimes(`${port.dir}/${file}`, time, time);
  };
  await put('user-a/kept.jpg', 25);
  await put('user-a/recent.jpg', 23);
  await put('user-a/old.jpg', 25);
  await put('user-a/old.jpg.abc.tmp', 25);
  await put('user-a/new.jpg.abc.tmp', 1);
  await put('user-b/old.jpg', 25);
  await images.clean('a', new Set(['kept.jpg']));
  assert.deepEqual(await names(port, 'user-a'), ['kept.jpg', 'new.jpg.abc.tmp', 'recent.jpg']);
  assert.deepEqual(await names(port, 'user-b'), ['old.jpg']);
  await images.clean('nobody', new Set());

  await put('user-a/first.jpg', 25);
  await put('user-a/second.jpg', 25);
  const failing = createImageFiles({ ...port, remove: async file => { if (file.endsWith('first.jpg')) throw new Error('busy'); await port.remove(file); } }, sha256, () => now);
  await assert.rejects(failing.clean('a', new Set(['kept.jpg'])), /busy/);
  assert.deepEqual(await names(port, 'user-a'), ['first.jpg', 'kept.jpg', 'new.jpg.abc.tmp', 'recent.jpg']);
});

const card = () => ({
  id: 'c', frontImageUrl: abc, backImageUrl: abc, imageUrl: abc,
  termRichText: `<p>q</p><img src="${abc}">`, definitionRichText: `<img src="${abc}">`,
});

test('externalizeCard saves each picture once and rewrites every use', async () => {
  const input = card();
  const saved = [];
  assert.equal(hasDataImages(input), true);
  assert.deepEqual(cardImageUrls(input), [abc]);
  const result = await externalizeCard(input, async url => { saved.push(url); return 'local-image:p.jpg'; });
  assert.deepEqual(saved, [abc]);
  assert.deepEqual(result, {
    id: 'c', frontImageUrl: 'local-image:p.jpg', backImageUrl: 'local-image:p.jpg', imageUrl: 'local-image:p.jpg',
    termRichText: '<p>q</p><img src="local-image:p.jpg">', definitionRichText: '<img src="local-image:p.jpg">',
  });
  assert.deepEqual(input, card());
  assert.equal(hasDataImages(result), false);
  assert.deepEqual(cardImageUrls(result), ['local-image:p.jpg']);
});

test('externalizeCard keeps the same object when nothing changes', async () => {
  const input = card();
  assert.equal(await externalizeCard(input, async () => null), input);
  const plain = { termRichText: '<p>data:x</p>', definitionRichText: '', imageUrl: 'https://example.com/a.jpg' };
  assert.equal(await externalizeCard(plain, async () => assert.fail('nothing to save')), plain);
  assert.equal(hasDataImages(plain), false);
});
