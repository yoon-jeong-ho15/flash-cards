const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

test('the old familiarity score API is gone, the legacy readers stay', () => {
  const api = require(path.resolve(__dirname, '../../../packages/types/src/index.ts'));
  for (const name of ['applyFamiliarity', 'CHOICE_QUIZ_CEILING', 'FAMILIARITY_LEARNING', 'FAMILIARITY_FAMILIAR', 'familiarityLevel',
    'averageFamiliarity', 'EMPTY_SET_TALLY', 'tallyBySet', 'familiarityTone', 'cardMatchesLevel', 'matchesSetLevel',
    'unfamiliarCount', 'canStudyUnfamiliarOnly']) assert.equal(name in api, false, name);
  for (const name of ['familiarityFromLegacy', 'listQuizAnswer', 'claimFirstAnswer', 'LEGACY_LEARNED_FAMILIARITY']) {
    assert.equal(name in api, true, name);
  }
});
