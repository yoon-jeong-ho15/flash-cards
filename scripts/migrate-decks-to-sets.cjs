#!/usr/bin/env node
/**
 * One-off Firestore migration for the decks → sets rename (commit 2d0158b).
 *
 *   flashcard_decks/{id}          → copied to flashcard_sets/{id} (same id, same fields)
 *   flashcard_cards/{id}.deckId   → copied to flashcard_cards/{id}.setId when setId is missing
 *
 * Nothing is deleted: flashcard_decks and each card's deckId stay as they are, so the
 * migration can be inspected or rolled back. Re-running it is safe; finished work is skipped.
 *
 * Usage (dry run by default, writes only with --apply):
 *   node scripts/migrate-decks-to-sets.cjs --project <firebase-project-id>
 *   node scripts/migrate-decks-to-sets.cjs --project <firebase-project-id> --apply
 *
 * Credentials: Application Default Credentials (`gcloud auth application-default login`)
 * or GOOGLE_APPLICATION_CREDENTIALS pointing at a service-account key. The Admin SDK
 * bypasses security rules, which is why flashcard_decks is still readable here.
 */
const BATCH_LIMIT = 400;
const LEGACY_SETS = 'flashcard_decks';
const SETS = 'flashcard_sets';
const CARDS = 'flashcard_cards';

const same = (a, b) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
function sortKeys(value) {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, sortKeys(value[key])]));
  }
  return value;
}

/** Plans and (with apply) performs the migration. `db` is a firebase-admin Firestore instance. */
async function migrate(db, { apply = false, log = console.log } = {}) {
  const [legacy, current, cards] = await Promise.all([
    db.collection(LEGACY_SETS).get(),
    db.collection(SETS).get(),
    db.collection(CARDS).get(),
  ]);
  const existing = new Map(current.docs.map(doc => [doc.id, doc.data()]));
  const report = { legacySets: legacy.docs.length, setsToCopy: 0, setsAlreadyCopied: 0, setConflicts: [], cardsToUpdate: 0, cardsAlreadyMigrated: 0, cardsWithoutSet: [] };
  const writes = [];

  for (const doc of legacy.docs) {
    const data = doc.data();
    if (!existing.has(doc.id)) {
      report.setsToCopy++;
      writes.push(batch => batch.set(db.collection(SETS).doc(doc.id), data));
    } else if (same(existing.get(doc.id), data)) {
      report.setsAlreadyCopied++;
    } else {
      // A set with this id was already written under the new name (e.g. edited after the rename). Keep it.
      report.setConflicts.push(doc.id);
    }
  }
  for (const doc of cards.docs) {
    const data = doc.data();
    if (data.setId) report.cardsAlreadyMigrated++;
    else if (data.deckId) {
      report.cardsToUpdate++;
      writes.push(batch => batch.update(doc.ref, { setId: data.deckId }));
    } else report.cardsWithoutSet.push(doc.id);
  }

  log(`${LEGACY_SETS}: ${report.legacySets}개`);
  log(`  → ${SETS}로 복사할 세트: ${report.setsToCopy}개 (이미 복사됨 ${report.setsAlreadyCopied}개)`);
  if (report.setConflicts.length) log(`  ! 이미 ${SETS}에 다른 내용으로 있어 건너뜀: ${report.setConflicts.join(', ')}`);
  log(`${CARDS}: setId를 채울 카드 ${report.cardsToUpdate}개 (이미 setId 있음 ${report.cardsAlreadyMigrated}개)`);
  if (report.cardsWithoutSet.length) log(`  ! deckId와 setId가 모두 없는 카드: ${report.cardsWithoutSet.join(', ')}`);

  if (!apply) {
    log('\n시험 실행이라 아무것도 쓰지 않았습니다. 실제로 반영하려면 --apply를 붙여 다시 실행하세요.');
    return report;
  }
  for (let i = 0; i < writes.length; i += BATCH_LIMIT) {
    const batch = db.batch();
    writes.slice(i, i + BATCH_LIMIT).forEach(write => write(batch));
    await batch.commit();
    log(`  쓰기 ${Math.min(i + BATCH_LIMIT, writes.length)}/${writes.length}`);
  }
  log(`\n완료: 세트 ${report.setsToCopy}개 복사, 카드 ${report.cardsToUpdate}개 갱신.`);
  return report;
}

async function main(argv) {
  const projectIndex = argv.indexOf('--project');
  const projectId = projectIndex >= 0 ? argv[projectIndex + 1] : undefined;
  if (!projectId) {
    console.error('사용법: node scripts/migrate-decks-to-sets.cjs --project <firebase-project-id> [--apply]');
    process.exit(1);
  }
  const apply = argv.includes('--apply');
  const { initializeApp, applicationDefault } = require('firebase-admin/app');
  const { getFirestore } = require('firebase-admin/firestore');
  const app = initializeApp({ projectId, ...(process.env.FIRESTORE_EMULATOR_HOST ? {} : { credential: applicationDefault() }) });
  console.log(`프로젝트 ${projectId}${process.env.FIRESTORE_EMULATOR_HOST ? ` (에뮬레이터 ${process.env.FIRESTORE_EMULATOR_HOST})` : ''} · ${apply ? '실제 반영' : '시험 실행'}\n`);
  await migrate(getFirestore(app), { apply });
}

module.exports = { migrate };
if (require.main === module) {
  main(process.argv.slice(2)).catch(error => { console.error(error); process.exit(1); });
}
