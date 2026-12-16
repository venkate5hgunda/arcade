import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameSession, recentUnfinishedGame, unfinishedGames, deleteGameSession, RESUME_MINUTES } from '../js/game-session.js';
import { KEYS, loadJSON, saveJSON, remove, onStorageFailure } from '../js/storage.js';
import { GAMES, loadGameModule } from '../js/game-catalog.js';
import { initialGameFromHash } from '../js/router.js';

const values = new Map();
globalThis.localStorage = {
  getItem: (key) => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: (key) => values.delete(key),
};

test('every game has its own inactivity window', () => {
  assert.deepEqual(Object.keys(RESUME_MINUTES).sort(), GAMES.map((game) => game.id).sort());
  assert.ok(new Set(Object.values(RESUME_MINUTES)).size > 4);
  assert.ok(Object.values(RESUME_MINUTES).every((minutes) => Number.isInteger(minutes) && minutes > 0));
});

test('storage failures are deduplicated and clear after recovery', async () => {
  values.clear();
  const failures = [];
  const originalGet = localStorage.getItem;
  const originalSet = localStorage.setItem;
  const originalRemove = localStorage.removeItem;
  const warn = console.warn;
  onStorageFailure((operation, key) => failures.push(`${operation}:${key}`));
  console.warn = () => {};
  try {
    onStorageFailure(null);
    localStorage.getItem = () => { throw new Error('Storage unavailable'); };
    assert.equal(loadJSON('broken', null), null);
    onStorageFailure((operation, key) => failures.push(`${operation}:${key}`));
    assert.deepEqual(failures, ['load:broken'], 'failures before UI setup are replayed on registration');
    assert.equal(loadJSON('broken', null), null);
    assert.deepEqual(failures, ['load:broken']);

    localStorage.setItem = () => { throw new Error('Storage unavailable'); };
    assert.equal(saveJSON('broken', { saved: true }), false);
    assert.equal(saveJSON('broken', { saved: true }), false);
    assert.deepEqual(failures, ['load:broken', 'save:broken'], 'each failing operation is reported once');
    localStorage.setItem = originalSet;
    assert.equal(saveJSON('broken', { saved: true }), true);
    localStorage.removeItem = () => { throw new Error('Storage unavailable'); };
    assert.equal(remove('broken'), false);
    assert.deepEqual(failures, ['load:broken', 'save:broken', 'remove:broken']);
  } finally {
    localStorage.getItem = originalGet;
    localStorage.setItem = originalSet;
    localStorage.removeItem = originalRemove;
    console.warn = warn;
    onStorageFailure(null);
  }
});

test('an unknown game is intentionally unavailable rather than a failed import', async () => {
  assert.equal(await loadGameModule('not-in-catalog'), null);
});

test('only an unfinished checkpoint returns to its actual saved round', () => {
  values.clear();
  const session = createGameSession('chess');
  assert.equal(session.state, null);
  session.save({ board: ['pawn'], turn: 'w' });
  assert.equal(recentUnfinishedGame(), 'chess');
  assert.deepEqual(createGameSession('chess').state, { board: ['pawn'], turn: 'w' });
  session.finish();
  assert.equal(recentUnfinishedGame(), null);
  assert.equal(createGameSession('chess').state, null);
});

test('deleting a saved game persists, preserves other games, and reports storage failures', () => {
  values.clear();
  createGameSession('chess').save({ turn: 'w' });
  createGameSession('ludo').save({ turn: 1 });
  assert.equal(deleteGameSession('chess'), true);
  assert.equal(createGameSession('chess').state, null);
  assert.deepEqual(unfinishedGames(), ['ludo']);
  const write = localStorage.setItem;
  const warn = console.warn;
  const warnings = [];
  try {
    localStorage.setItem = () => { throw new Error('Storage blocked'); };
    console.warn = message => warnings.push(message);
    assert.equal(deleteGameSession('ludo'), false);
    assert.deepEqual(unfinishedGames(), ['ludo']);
    assert.match(warnings[0], /Storage save failed/);
  } finally {
    localStorage.setItem = write;
    console.warn = warn;
  }
  assert.equal(deleteGameSession('ludo'), true);
  assert.deepEqual(unfinishedGames(), []);
});

test('expired and malformed checkpoints are deleted without erasing fresh games', () => {
  values.clear();
  const now = Date.now();
  saveJSON(KEYS.GAME_SESSIONS, {
    blackjack: { state: { cards: [] }, savedAt: now - RESUME_MINUTES.blackjack * 60_000 },
    chess: { state: { turn: 'b' }, savedAt: now - 1000 },
    ludo: { state: [], savedAt: now },
    unknown: { state: { test: 1 }, savedAt: now },
  });
  assert.equal(recentUnfinishedGame(now), 'chess');
  assert.deepEqual(Object.keys(loadJSON(KEYS.GAME_SESSIONS, {})), ['chess']);
  assert.equal(createGameSession('blackjack').state, null);
});

test('the most recent unfinished game wins and leaving refreshes inactivity', () => {
  values.clear();
  const chess = createGameSession('chess');
  chess.save({ turn: 'w' });
  const cards = createGameSession('blackjack');
  cards.save({ turn: 1 });
  assert.equal(recentUnfinishedGame(), 'blackjack');
  const saved = loadJSON(KEYS.GAME_SESSIONS, {});
  saved.chess.savedAt = Date.now() - 30_000;
  saveJSON(KEYS.GAME_SESSIONS, saved);
  chess.touch();
  assert.equal(recentUnfinishedGame(), 'chess');
  chess.stop();
  chess.finish();
  assert.ok(createGameSession('chess').state);
});

test('home remains home with saved rounds, while a direct game URL opens that game', () => {
  values.clear();
  createGameSession('chess').save({ turn: 'w' });
  assert.equal(initialGameFromHash('#/'), null);
  assert.equal(initialGameFromHash(''), null);
  assert.equal(initialGameFromHash('#/games/chess'), 'chess');
  assert.equal(initialGameFromHash('#/games/pool'), 'pool');
  assert.equal(initialGameFromHash('#/games/unknown'), null);
});

test('resume list includes every live game, newest first, and removes expired rounds', () => {
  values.clear();
  const now = Date.now();
  saveJSON(KEYS.GAME_SESSIONS, {
    chess: { state: { turn: 'w' }, savedAt: now - 30_000 },
    ludo: { state: { turn: 1 }, savedAt: now - 1_000 },
    blackjack: { state: { turn: 1 }, savedAt: now - RESUME_MINUTES.blackjack * 60_000 },
  });
  assert.deepEqual(unfinishedGames(now), ['ludo', 'chess']);
  assert.deepEqual(Object.keys(loadJSON(KEYS.GAME_SESSIONS, {})), ['chess', 'ludo']);
  createGameSession('ludo').finish();
  assert.deepEqual(unfinishedGames(now), ['chess']);
});

test('expired games cannot be made fresh by touching them', () => {
  values.clear();
  const round = createGameSession('blackjack');
  round.save({ turn: 1 });
  const saved = loadJSON(KEYS.GAME_SESSIONS, {});
  saved.blackjack.savedAt -= RESUME_MINUTES.blackjack * 60_000;
  saveJSON(KEYS.GAME_SESSIONS, saved);
  assert.equal(round.isExpired(), true);
  round.touch();
  assert.equal(recentUnfinishedGame(), null);
});

test('a timed round cannot outlive its own clock even within its resume window', () => {
  values.clear();
  const now = Date.now();
  saveJSON(KEYS.GAME_SESSIONS, {
    'whack-a-mole': { state: { deadline: now - 1 }, savedAt: now - 1000 },
  });
  assert.equal(recentUnfinishedGame(now), null);
  assert.equal(loadJSON(KEYS.GAME_SESSIONS, null), null);
});

test('a six-minute Charades turn is not expired before its clock finishes', () => {
  values.clear();
  const now = Date.now();
  saveJSON(KEYS.GAME_SESSIONS, {
    'dumb-charades': { state: { phase: 'acting', duration: 360, deadline: now + 20_000 }, savedAt: now - 340_000 },
  });
  assert.deepEqual(unfinishedGames(now), ['dumb-charades']);
});

test('each catalog game expires at its own configured inactivity boundary', () => {
  values.clear();
  const now = Date.now();
  const saved = Object.fromEntries(GAMES.map(({ id }) => [id, {
    savedAt: now - RESUME_MINUTES[id] * 60_000,
    state: id === 'whack-a-mole' ? { deadline: now + 60_000 } : { inProgress: true },
  }]));
  saveJSON(KEYS.GAME_SESSIONS, saved);
  assert.equal(recentUnfinishedGame(now), null);
  assert.equal(loadJSON(KEYS.GAME_SESSIONS, null), null);
});
