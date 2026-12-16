import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { MAX_ROOM_SEATS, MultiplayerRoom, roomShareMessage } from '../js/multiplayer.js';
import { newCatan, catanView, validCatanCheckpoint } from '../games/catan.js';
import { createBusiness, publicBusiness, validBusiness } from '../games/business-engine.js';
import { applyRemoteBusinessAction } from '../games/business.js';

globalThis.crypto ??= webcrypto;
globalThis.location = new URL('https://example.test/arcade/index.html#/');
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } });

class FakeChannel {
  constructor(label) { this.label = label; this.readyState = 'connecting'; }
  send(data) { this.sent = data; this.other?.onmessage?.({ data }); }
  close() { this.readyState = 'closed'; this.onclose?.(); }
}
class FakePeer {
  static instances = [];
  constructor(config) {
    this.config = config;
    this.iceGatheringState = 'complete';
    this.signalingState = 'stable';
    this.connectionState = 'new';
    FakePeer.instances.push(this);
  }
  createDataChannel(label, options) {
    assert.equal(options.ordered, true);
    return (this.channel = new FakeChannel(label));
  }
  async createOffer() { return { type: 'offer', sdp: 'v=0\r\nfake-offer' }; }
  async createAnswer() { return { type: 'answer', sdp: 'v=0\r\nfake-answer' }; }
  async setLocalDescription(value) {
    this.localDescription = value;
    if (value.type === 'offer') this.signalingState = 'have-local-offer';
  }
  async setRemoteDescription(value) {
    this.remoteDescription = value;
    if (value.type === 'answer') this.signalingState = 'stable';
  }
  addEventListener() {}
  removeEventListener() {}
  close() { this.connectionState = 'closed'; }
}
globalThis.RTCPeerConnection = FakePeer;

test('room capacity is 32 while UNO admits up to 20 selected seats', async () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  host.members.push(...Array.from({ length: MAX_ROOM_SEATS - 1 }, (_, index) => ({
    id: crypto.randomUUID(), name: `Guest ${index + 1}`, connected: true, admitted: true,
  })));
  try {
    assert.equal(host.members.length, 32);
    const players = host.members.slice(0, 20).map(member => member.id);
    host.startGame('uno', players);
    assert.equal(host.activeGame.playerIds.length, 20);
    assert.throws(() => host.startGame('uno', host.members.slice(0, 21).map(member => member.id)),
      /selected player count/);
    await assert.rejects(host.createInvite(), /Room is full \(32 participants maximum\)/);
  } finally {
    host.close();
  }
});

test('Business supports six room seats, private deck order and nonturn auction responses', async () => {
  const host = new MultiplayerRoom(), guests = Array.from({ length: 5 }, () => new MultiplayerRoom());
  host.createHost('Banker');
  const events = guests.map(() => []);
  for (const [index, guest] of guests.entries()) {
    guest.on(event => { if (event.type === 'action') events[index].push(event); });
    const answer = await guest.joinInvite(await host.createInvite(), `Trader ${index + 1}`);
    await host.acceptAnswer(answer);
    const hp = FakePeer.instances.at(-2), gp = FakePeer.instances.at(-1);
    const channel = new FakeChannel('arcade');
    hp.channel.other = channel; channel.other = hp.channel;
    gp.ondatachannel({ channel });
    hp.channel.readyState = channel.readyState = 'open';
    hp.channel.onopen(); channel.onopen();
  }
  try {
    assert.throws(() => host.startGame('business', [host.peerId]), /player count/);
    host.startGame('business', [host.peerId, ...guests.map(g => g.peerId)]);
    const state = createBusiness(6);
    state.current = 5;
    const view = publicBusiness(state);
    host.saveGame('business', { state, round: 0 });
    let received;
    host.on(event => { if (event.type === 'action') received = event; });
    guests[4].sendAction({ type: 'bs-request', revision: 0, round: 0, move: { type: 'roll' } });
    assert.equal(received.from, guests[4].peerId);
    const resolved = applyRemoteBusinessAction(state, received.action, 0, received.from,
      host.activeGame.playerIds, [1, 2]);
    assert.equal(resolved.revision, 1, 'the actual transport event envelope passes renderer authority checks');
    assert.equal(resolved.players[5].position, 3);
    assert.equal(events.every(list => list.length === 0), true, 'host does not broadcast guest requests');
    host.sendPrivateAction(guests[4].peerId, { type: 'bs-state', round: 0, view });
    assert.equal(events[4].at(-1).action.type, 'bs-state');
    assert.equal(validBusiness(events[4].at(-1).action.view, 6, { publicView: true }), true);
    assert.equal(events.slice(0, 4).every(list => list.length === 0), true);
    assert.equal(host.peers.get(guests[0].peerId).channel.sent.includes('"decks"'), false);
    assert.throws(() => guests[4].sendAction({ type: 'bs-request', move: { type: 'x', data: 'z'.repeat(8100) } }),
      /Invalid game action/);
    host.members.find(m => m.id === guests[0].peerId).connected = false;
    assert.doesNotThrow(() => guests[4].sendAction({ type: 'bs-sync' }),
      'snapshot requests work while another player reconnects');
  } finally {
    guests.forEach(guest => guest.close());
    host.close();
  }
});

test('offline invite and answer require a second exchange; several sequential guests can join', async () => {
  const host = new MultiplayerRoom();
  const guest = new MultiplayerRoom();
  const events = [];
  guest.on((event) => events.push(event));
  host.createHost('Host');
  const invite = await host.createInvite();
  assert.match(invite, /invite=/);
  assert.deepEqual(FakePeer.instances.at(-1).config.iceServers, []);
  const answer = await guest.joinInvite(invite, 'Guest');
  assert.match(answer, /answer=/);
  assert.equal(host.members.length, 1);
  assert.equal(guest.members[0].connected, false);
  await host.acceptAnswer(answer);
  await assert.rejects(host.acceptAnswer(answer), /No pending invitation/);
  const hp = FakePeer.instances.at(-2);
  const gp = FakePeer.instances.at(-1);
  const guestChannel = new FakeChannel('arcade');
  hp.channel.other = guestChannel;
  guestChannel.other = hp.channel;
  gp.ondatachannel({ channel: guestChannel });
  hp.channel.readyState = guestChannel.readyState = 'open';
  hp.channel.onopen();
  guestChannel.onopen();
  assert.equal(host.members[1].connected, true);
  assert.equal(guest.members.length, 2);
  host.startGame('chess', [host.peerId, guest.peerId]);
  assert.equal(guest.activeGame.id, 'chess');
  assert.equal(guest.activeGame.seed, host.activeGame.seed, 'host seed reaches the guest unchanged');
  assert.ok(Number.isInteger(host.activeGame.seed) && host.activeGame.seed >= 0 &&
    host.activeGame.seed <= 0xffffffff);
  const selectedStarts = events.filter((event) => event.type === 'game' && event.game);
  host.startGame('chess', [host.peerId, guest.peerId]);
  assert.equal(events.filter((event) => event.type === 'game' && event.game).length,
    selectedStarts.length + 1, 'restarting the same game notifies the selected guest');
  assert.throws(() => host.startGame('chess', [guest.peerId, host.peerId]), /host first/);
  assert.throws(() => host.startGame('chess', [host.peerId]), /player count/);
  assert.throws(() => host.startGame('minesweeper', [host.peerId]), /local-only/);
  assert.throws(() => host.startGame('not-in-catalog', [host.peerId]), /local-only/);
  const actions = [];
  host.on((event) => { if (event.type === 'action') actions.push(event); });
  guest.sendAction({ type: 'move', from: 'e2', to: 'e4' });
  const firstAction = guestChannel.sent;
  assert.equal(actions.at(-1).from, guest.peerId);
  assert.equal(actions.at(-1).sequence, 1);
  assert.equal(events.at(-1).sequence, 1);
  host.sendAction({ type: 'move', from: 'e7', to: 'e5' });
  assert.equal(actions.at(-1).from, host.peerId);
  assert.equal(actions.at(-1).sequence, 2);
  assert.equal(events.at(-1).sequence, 2);
  const priorActions = actions.length;
  const errors = [];
  host.on((event) => { if (event.type === 'error') errors.push(event.message); });
  guestChannel.send(firstAction);
  assert.match(errors.at(-1), /duplicate room message/, 'replayed requests are rejected');
  assert.equal(actions.length, priorActions);
  const wrongGame = JSON.stringify({
    v: 1, room: host.roomId, id: guest.peerId, request: `${guest.peerId}:999`,
    kind: 'action', game: 'connect-four', action: { type: 'move' },
  });

  guestChannel.send(wrongGame);
  assert.equal(actions.length, priorActions, 'host rejects actions for a different active game');
  guestChannel.send(JSON.stringify({
    v: 1, room: host.roomId, id: guest.peerId, request: `${guest.peerId}:1000`,
    kind: 'action', game: 'chess', action: { type: 'move', data: 'x'.repeat(8100) },
  }));
  assert.equal(actions.length, priorActions, 'host rejects oversized action payloads');
  host.setAdmission(guest.peerId, false);
  assert.equal(host.activeGame, null);
  assert.equal(guest.activeGame, null);
  assert.throws(() => guest.sendAction({ type: 'move' }), /not playing/);
  guestChannel.send(JSON.stringify({
    v: 1, room: host.roomId, id: guest.peerId, request: `${guest.peerId}:1001`,
    kind: 'action', game: 'chess', action: { type: 'move' },
  }));
  assert.equal(actions.length, priorActions, 'unadmitted guest cannot relay actions');
  const next = await host.createInvite();
  assert.notEqual(next, invite);
  assert.equal(host.members.length, 2);
  assert.ok(events.some((event) => event.type === 'game'));
  guest.close();
  host.close();
});

test('guest admission survives the data channel opening during answer acceptance', async () => {
  const host = new MultiplayerRoom();
  const guest = new MultiplayerRoom();
  const errors = [];
  host.on(event => { if (event.type === 'error') errors.push(event.message); });
  guest.on(event => { if (event.type === 'error') errors.push(event.message); });
  host.createHost('Host');
  const answer = await guest.joinInvite(await host.createInvite(), 'Guest');
  const hp = FakePeer.instances.at(-2);
  const gp = FakePeer.instances.at(-1);
  const channel = new FakeChannel('arcade');
  hp.channel.other = channel;
  channel.other = hp.channel;
  gp.ondatachannel({ channel });
  hp.setRemoteDescription = async (value) => {
    hp.remoteDescription = value;
    hp.signalingState = 'stable';
    hp.channel.readyState = channel.readyState = 'open';
    hp.channel.onopen();
    channel.onopen();
  };
  await host.acceptAnswer(answer);
  assert.deepEqual(errors, []);
  assert.equal(host.members[1].connected, true);
  assert.equal(host.members[1].admitted, true);
  assert.equal(guest.members.find(member => member.id === guest.peerId).connected, true);
  assert.equal(guest.members.find(member => member.id === guest.peerId).admitted, true);
  host.startGame('crazy-eights', [host.peerId, guest.peerId]);
  assert.equal(guest.activeGame.id, 'crazy-eights');
  guest.close();
  host.close();
});

test('answer acceptance stays pending until hello and reports an unestablished connection on both devices', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const host = new MultiplayerRoom();
  const guest = new MultiplayerRoom();
  try {
    host.createHost('Host');
    const answer = await guest.joinInvite(await host.createInvite(), 'Guest');
    await host.acceptAnswer(answer);
    assert.equal(host.members[1].admitted, true);
    assert.equal(host.members[1].connected, false);
    t.mock.timers.tick(20000);
    assert.match(host.connectionIssue, /Guest admitted, but no direct connection/);
    assert.equal(guest.connectionIssue, '');
    t.mock.timers.tick(40000);
    assert.match(guest.connectionIssue, /Ask them to accept your answer in their original tab/);
    const hp = FakePeer.instances.at(-2);
    const gp = FakePeer.instances.at(-1);
    const channel = new FakeChannel('arcade');
    hp.channel.other = channel;
    channel.other = hp.channel;
    gp.ondatachannel({ channel });
    hp.channel.readyState = channel.readyState = 'open';
    hp.channel.onopen();
    channel.onopen();
    assert.equal(host.connectionIssue, '');
    assert.equal(guest.connectionIssue, '');
    assert.equal(host.members[1].connected, true);
    channel.onerror();
    assert.match(guest.connectionIssue, /Direct data channel error on this device/);
    gp.connectionState = 'failed';
    gp.onconnectionstatechange();
    assert.match(guest.connectionIssue, /offline/);
    assert.equal(guest.members.find(member => member.id === guest.peerId).connected, false);
  } finally {
    host.close();
    guest.close();
    t.mock.timers.reset();
  }
});

test('UNO requests reach host only; private hands reach only their selected recipient', async () => {
  const host = new MultiplayerRoom();
  const guests = [new MultiplayerRoom(), new MultiplayerRoom(), new MultiplayerRoom()];
  const seen = guests.map(() => []);
  host.createHost('Host');
  for (const [index, guest] of guests.entries()) {
    guest.on(event => { if (event.type === 'action') seen[index].push(event); });
    const invite = await host.createInvite();
    const answer = await guest.joinInvite(invite, `Guest ${index + 1}`);
    await host.acceptAnswer(answer);
    const hp = FakePeer.instances.at(-2);
    const gp = FakePeer.instances.at(-1);
    const channel = new FakeChannel('arcade');
    hp.channel.other = channel;
    channel.other = hp.channel;
    gp.ondatachannel({ channel });
    hp.channel.readyState = channel.readyState = 'open';
    hp.channel.onopen();
    channel.onopen();
  }
  host.startGame('uno', [host.peerId, guests[0].peerId, guests[1].peerId]);
  let request;
  host.on(event => { if (event.type === 'action') request = event; });
  guests[0].sendAction({ type: 'uno-request', move: { type: 'draw' } });
  assert.equal(request.from, guests[0].peerId);
  assert.equal(request.action.move.type, 'draw');
  assert.deepEqual(seen.map(events => events.length), [0, 0, 0]);
  const card = { id: 5, color: 'red', value: '3' };
  host.sendPrivateAction(guests[0].peerId, {
    type: 'uno-state', revision: 1, view: { hand: [card], counts: [7, 1, 7] },
  });
  assert.deepEqual(seen.map(events => events.length), [1, 0, 0]);
  assert.deepEqual(seen[0][0].action.view.hand, [card]);
  assert.equal(host.peers.get(guests[1].peerId).channel.sent.includes('"hand"'), false);
  assert.equal(host.peers.get(guests[2].peerId).channel.sent.includes('"hand"'), false);
  assert.throws(() => host.sendPrivateAction(guests[2].peerId, { type: 'uno-state' }), /recipient/);
  guests.forEach(guest => guest.close());
  host.close();
});

test('Crazy Eights sends requests to the host and only delivers each private hand to its seat', async () => {
  const host = new MultiplayerRoom();
  const guests = [new MultiplayerRoom(), new MultiplayerRoom()];
  const received = guests.map(() => []);
  host.createHost('Host');
  for (const [index, guest] of guests.entries()) {
    guest.on(event => { if (event.type === 'action') received[index].push(event.action); });
    const invite = await host.createInvite();
    const answer = await guest.joinInvite(invite, `Guest ${index + 1}`);
    await host.acceptAnswer(answer);
    const hp = FakePeer.instances.at(-2);
    const gp = FakePeer.instances.at(-1);
    const channel = new FakeChannel('arcade');
    hp.channel.other = channel;
    channel.other = hp.channel;
    gp.ondatachannel({ channel });
    hp.channel.readyState = channel.readyState = 'open';
    hp.channel.onopen();
    channel.onopen();
  }
  host.startGame('crazy-eights', [host.peerId, guests[0].peerId]);
  let request;
  host.on(event => { if (event.type === 'action') request = event.action; });
  guests[0].sendAction({ type: 'ce-request', revision: 1, move: { type: 'draw' } });
  assert.equal(request.type, 'ce-request');
  assert.deepEqual(received, [[], []], 'requests must never broadcast hidden actions');
  assert.throws(() => guests[1].sendAction({ type: 'ce-request' }), /not playing/);
  host.sendPrivateAction(guests[0].peerId, { type: 'ce-state', view: { hand: [{ rank: 'A', suit: '♠' }] } });
  assert.equal(received[0][0].view.hand[0].rank, 'A');
  assert.deepEqual(received[1], []);
  assert.equal(host.peers.get(guests[1].peerId).channel.sent.includes('"hand"'), false);
  guests.forEach(guest => guest.close());
  host.close();
});

test('malformed links, wrong room and oversized links are rejected', async () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const invite = await host.createInvite();
  const guest = new MultiplayerRoom();
  await assert.rejects(guest.joinInvite('https://evil.test/arcade/index.html?invite=x', 'Guest'), /different arcade/);
  await assert.rejects(guest.joinInvite(invite.replace('invite=', 'invite=x&invite='), 'Guest'), /exactly one/);
  await assert.rejects(guest.joinInvite('https://example.test/arcade/index.html?invite=r!!!', 'Guest'), /encoding/);
  await assert.rejects(guest.joinInvite('x'.repeat(16001), 'Guest'), /oversized/);
  const answer = await guest.joinInvite(invite, 'Guest');
  const other = new MultiplayerRoom();
  other.createHost('Other');
  await assert.rejects(other.acceptAnswer(answer), /different room/);
  host.close();
  guest.close();
  other.close();
});

test('online peer enables public STUN and share safely falls back to manual copy', async () => {
  navigator.onLine = true;
  const host = new MultiplayerRoom();
  host.createHost('Host');
  await host.createInvite();
  assert.match(FakePeer.instances.at(-1).config.iceServers[0].urls, /^stun:/);
  assert.deepEqual(await host.share('https://example.test/link'), { method: 'manual', url: 'https://example.test/link' });
  assert.throws(() => host.startGame('chess', [crypto.randomUUID()]), /admitted players/);
  host.close();
  navigator.onLine = false;
});

test('room sharing includes role-specific steps and the unmodified link across all delivery paths', async () => {
  const previousNavigator = globalThis.navigator;
  const host = new MultiplayerRoom();
  const url = 'https://example.test/arcade/index.html?invite=abc#/';
  const context = { kind: 'invite', name: 'Host', gameName: 'Island Charter' };
  const invitation = roomShareMessage(url, context);
  assert.match(invitation.title, /Island Charter/);
  assert.match(invitation.text, /Host invited you/);
  assert.equal(invitation.steps.length, 3);
  assert.match(invitation.message, /1\. Open the link/);
  assert.match(invitation.message, /2\. Tap “Join and create answer”/);
  assert.ok(invitation.message.endsWith(url));
  const answer = roomShareMessage(url.replace('invite=', 'answer='), { kind: 'answer', name: 'Guest' });
  assert.match(answer.title, /Guest is ready to join/);
  assert.match(answer.text, /original host tab/);
  assert.match(answer.text, /Paste guest answer URL/);
  assert.doesNotMatch(answer.text, /enter your name/);
  let shared, copied;
  const errors = [];
  host.on(event => { if (event.type === 'error') errors.push(event.message); });
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
      share: async data => { shared = data; },
      clipboard: { writeText: async text => { copied = text; } },
    } });
    assert.deepEqual(await host.share(url, context), { method: 'share' });
    assert.deepEqual(shared, { title: invitation.title, text: `${invitation.text}\n\n${url}` });
    assert.equal(shared.text.split(url).length, 2, 'text-only native targets receive the full link exactly once');
    assert.equal(copied, undefined);
    navigator.share = async () => { throw Object.assign(new Error('Cancelled'), { name: 'AbortError' }); };
    assert.deepEqual(await host.share(url, context), { method: 'cancelled' });
    assert.equal(copied, undefined, 'cancellation must not silently copy');
    navigator.share = async () => { throw new Error('Native sharing unavailable'); };
    assert.deepEqual(await host.share(url, context), { method: 'clipboard' });
    assert.equal(errors.at(-1), 'Native sharing unavailable');
    assert.equal(copied, invitation.message, 'failed native sharing copies the complete invitation');
    navigator.share = undefined;
    assert.deepEqual(await host.share(url, context), { method: 'clipboard' });
    assert.equal(copied, invitation.message);
    navigator.clipboard = undefined;
    assert.deepEqual(await host.share(url, context), { method: 'manual', url: invitation.message });
    await assert.rejects(host.share('x'.repeat(16001), context), /oversized/);
  } finally {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: previousNavigator });
    host.close();
  }
});

test('reconnect share copy identifies the original seat and whether play resumes', () => {
  const url = 'https://example.test/arcade/index.html?invite=abc#/';
  const context = { kind: 'invite', name: 'Host', reconnectingName: 'Original Guest', gameName: 'Island Charter' };
  const resumed = roomShareMessage(url, { ...context, resumeGame: true });
  assert.equal(resumed.title, 'Arcade · Rejoin Island Charter');
  assert.match(resumed.message, /original name: Original Guest/);
  assert.match(resumed.message, /play resumes when everyone reconnects/);
  assert.doesNotMatch(resumed.message, /start the game/);
  assert.ok(resumed.message.endsWith(url));
  const lobby = roomShareMessage(url, context);
  assert.match(lobby.message, /restore your seat, then choose a game/);
  assert.doesNotMatch(lobby.message, /play resumes/);
});

test('only supported catalog games can start remotely and room restart resets sequence', () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const guestIds = Array.from({ length: 3 }, () => crypto.randomUUID());
  host.members.push(...guestIds.map((id, index) =>
    ({ id, name: `Guest ${index + 1}`, connected: true, admitted: true })));
  for (const game of ['tictactoe', 'connect-four', 'chess', 'crazy-eights']) {
    host.startGame(game, [host.peerId, guestIds[0]]);
    assert.equal(host.activeGame.id, game);
    assert.equal(host.activeGame.playerIds.length, 2);
    assert.throws(() => host.startGame(game, [host.peerId, ...guestIds]), /player count/);
  }
  for (const game of ['snakes-ladders', 'ludo', 'uno']) {
    for (const count of [2, 3, 4]) {
      host.startGame(game, [host.peerId, ...guestIds.slice(0, count - 1)]);
      assert.equal(host.activeGame.playerIds.length, count);
      assert.equal(host.activeGame.playerIds[0], host.peerId);
    }
    assert.throws(() => host.startGame(game, [host.peerId]), /player count/);
  }
  for (const game of ['minesweeper', 'blackjack']) {
    assert.throws(() => host.startGame(game, [host.peerId]), /local-only/);
  }
  host.startGame('ludo', [host.peerId, guestIds[0]]);
  host.sendAction({ type: 'move' });
  assert.equal(host.actionSequence, 1);
  host.close();
  host.createHost('Second host');
  assert.equal(host.actionSequence, 0);
  host.close();
});

test('only selected guests receive game-start events; observers remain in the lobby', async () => {
  const host = new MultiplayerRoom();
  const guests = [new MultiplayerRoom(), new MultiplayerRoom(), new MultiplayerRoom()];
  const events = guests.map(() => []);
  host.createHost('Host');
  for (const [index, guest] of guests.entries()) {
    guest.on((event) => events[index].push(event));
    const invite = await host.createInvite();
    const answer = await guest.joinInvite(invite, `Guest ${index + 1}`);
    await host.acceptAnswer(answer);
    const hp = FakePeer.instances.at(-2);
    const gp = FakePeer.instances.at(-1);
    const guestChannel = new FakeChannel('arcade');
    hp.channel.other = guestChannel;
    guestChannel.other = hp.channel;
    gp.ondatachannel({ channel: guestChannel });
    hp.channel.readyState = guestChannel.readyState = 'open';
    hp.channel.onopen();
    guestChannel.onopen();
  }
  const hostGames = [];
  host.on((event) => { if (event.type === 'game') hostGames.push(event); });
  host.startGame('tictactoe', [host.peerId, guests[0].peerId]);
  assert.equal(hostGames.at(-1).game.playerIds[0], host.peerId);
  assert.equal(events[0].filter((event) => event.type === 'game' && event.game).length, 1);
  assert.equal(events[1].filter((event) => event.type === 'game' && event.game).length, 0);
  assert.equal(events[2].filter((event) => event.type === 'game' && event.game).length, 0);
  assert.equal(guests[1].activeGame.id, 'tictactoe', 'spectator sees room state, not a start event');
  host.startGame('chess', [host.peerId, guests[1].peerId]);
  assert.equal(events[0].at(-1).game, null, 'former player returns to lobby');
  assert.equal(events[1].at(-1).game.id, 'chess');
  host.startGame('ludo', [host.peerId, ...guests.map((guest) => guest.peerId)]);
  for (const [index, guest] of guests.entries()) {
    assert.equal(guest.activeGame.seed, host.activeGame.seed);
    assert.equal(events[index].at(-1).game.seed, host.activeGame.seed);
    assert.deepEqual(guest.activeGame.playerIds, host.activeGame.playerIds);
  }
  host.startGame('snakes-ladders', [host.peerId, guests[1].peerId, guests[2].peerId]);
  assert.equal(events[0].at(-1).game, null);
  assert.equal(events[1].at(-1).game.seed, host.activeGame.seed);
  assert.equal(events[2].at(-1).game.seed, host.activeGame.seed);
  guests.forEach((guest) => guest.close());
  host.close();
});

test('raw fallback remains readable and malformed compressed payloads fail safely', async () => {
  const compression = globalThis.CompressionStream;
  const decompression = globalThis.DecompressionStream;
  const host = new MultiplayerRoom();
  const guest = new MultiplayerRoom();
  try {
    globalThis.CompressionStream = undefined;
    host.createHost('HøST');
    const invite = await host.createInvite();
    assert.match(new URL(invite).searchParams.get('invite'), /^r/);
    globalThis.DecompressionStream = undefined;
    const answer = await guest.joinInvite(invite, 'Güest');
    await host.acceptAnswer(answer);
    assert.equal(host.members[1].name, 'Güest');
    const broken = new URL(invite);
    broken.searchParams.set('invite', 'zYWJj');
    await assert.rejects(new MultiplayerRoom().joinInvite(broken.href, 'Test'), /cannot read compressed/);
  } finally {
    host.close();
    guest.close();
    globalThis.CompressionStream = compression;
    globalThis.DecompressionStream = decompression;
  }
});

async function connectGuest(host, name, reconnectingId = null) {
  const guest = new MultiplayerRoom();
  const answer = await guest.joinInvite(await host.createInvite(reconnectingId), name);
  await host.acceptAnswer(answer);
  const hp = FakePeer.instances.at(-2);
  const gp = FakePeer.instances.at(-1);
  const channel = new FakeChannel('arcade');
  hp.channel.other = channel;
  channel.other = hp.channel;
  gp.ondatachannel({ channel });
  hp.channel.readyState = channel.readyState = 'open';
  hp.channel.onopen();
  channel.onopen();
  return { guest, hostChannel: hp.channel, guestChannel: channel };
}

test('a wrong reconnect name cancels the stale transport without losing the seat or game', async () => {
  const host = new MultiplayerRoom();
  const wrong = new MultiplayerRoom();
  const corrected = new MultiplayerRoom();
  host.createHost('Host');
  const original = await connectGuest(host, 'Original Guest');
  try {
    host.startGame('chess', [host.peerId, original.guest.peerId]);
    const activeGame = structuredClone(host.activeGame);
    original.hostChannel.close();
    original.guestChannel.close();
    const invite = await host.createInvite(original.guest.peerId);
    const rejectedPeer = host.peers.get(original.guest.peerId);
    const rejected = await wrong.joinInvite(invite, 'Different Guest');
    await assert.rejects(host.acceptAnswer(rejected), /create a new invite for Original Guest/);
    assert.equal(host.peers.has(original.guest.peerId), false);
    assert.equal(rejectedPeer.pc.connectionState, 'closed');
    assert.equal(rejectedPeer.channel.readyState, 'closed');
    assert.deepEqual(host.activeGame, activeGame);
    assert.equal(host.members.length, 2);
    await assert.rejects(host.acceptAnswer(rejected), /No pending invitation/);
    const freshInvite = await host.createInvite(original.guest.peerId);
    assert.notEqual(host.peers.get(original.guest.peerId), rejectedPeer, 'recovery uses a fresh transport');
    const answer = await corrected.joinInvite(freshInvite, 'Original Guest');
    await host.acceptAnswer(answer);
    assert.equal(host.peers.get(original.guest.peerId).pc.signalingState, 'stable');
    assert.equal(host.members[1].name, 'Original Guest');
    assert.deepEqual(host.activeGame, activeGame);
  } finally {
    original.guest.close();
    wrong.close();
    corrected.close();
    host.close();
  }
});

test('island game requires three seats and keeps each room hand private', async () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const first = await connectGuest(host, 'First');
  const second = await connectGuest(host, 'Second');
  const third = await connectGuest(host, 'Third');
  const seen = [[], []];
  first.guest.on(event => { if (event.type === 'action') seen[0].push(event.action); });
  second.guest.on(event => { if (event.type === 'action') seen[1].push(event.action); });
  try {
    assert.throws(() => host.startGame('catan', [host.peerId, first.guest.peerId]), /player count/);
    host.startGame('catan', [host.peerId, first.guest.peerId, second.guest.peerId]);
    assert.equal(first.guest.activeGame.id, 'catan');
    const island = newCatan(3);
    const snapshot = { type: 'ct-state', revision: 1, view: catanView(island, 1) };
    assert.ok(JSON.stringify(snapshot).length > 8000, 'the actual island view exceeds ordinary action limits');
    host.sendPrivateAction(first.guest.peerId, snapshot);
    assert.deepEqual(seen[0].at(-1), snapshot, 'the initial island board reaches the first guest');
    assert.equal(seen[1].length, 0, 'private island board never reaches the other guest');
    assert.throws(() => first.guest.sendAction(snapshot), /Invalid game action/);
    assert.throws(() => host.sendPrivateAction(first.guest.peerId,
      { type: 'ct-state', view: 'x'.repeat(30000) }), /Invalid game action/);
    host.sendPrivateAction(first.guest.peerId, {
      type: 'ct-state', revision: 2, view: { goods: { timber: 3 }, dev: [{ type: 'victory' }] },
    });

    assert.equal(seen[0].at(-1).view.goods.timber, 3);
    assert.equal(seen[1].length, 0);
    assert.equal(second.hostChannel.sent.includes('"victory"'), false);
    host.startGame('catan', [host.peerId, first.guest.peerId, second.guest.peerId, third.guest.peerId]);
    const fourPlayerView = { type: 'ct-state', revision: 1, view: catanView(newCatan(4), 2) };
    host.sendPrivateAction(second.guest.peerId, fourPlayerView);
    assert.deepEqual(seen[1].at(-1), fourPlayerView, 'a four-player island board reaches its own guest');
    assert.equal(seen[0].length, 2, 'another guest’s four-player board stays private');
    assert.equal(third.hostChannel.sent.includes('"ct-state"'), false);
  } finally {
    first.guest.close();
    second.guest.close();
    third.guest.close();
    host.close();
  }
});

test('an interrupted guest keeps their seat and island when re-invited, even with another player offline', async () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const first = await connectGuest(host, 'First');
  const second = await connectGuest(host, 'Second');
  try {
    host.startGame('catan', [host.peerId, first.guest.peerId, second.guest.peerId]);
    second.hostChannel.close(); second.guestChannel.close();
    first.hostChannel.close(); first.guestChannel.close();
    assert.equal(host.activeGame.id, 'catan');
    assert.equal(first.guest.activeGame.id, 'catan');
    assert.equal(host.members.length, 3);
    assert.throws(() => host.sendAction({ type: 'ct-request' }), /disconnected/);
    const answer = await first.guest.joinInvite(await host.createInvite(first.guest.peerId), 'First');
    await host.acceptAnswer(answer);
    const hp = FakePeer.instances.at(-2);
    const gp = FakePeer.instances.at(-1);
    const channel = new FakeChannel('arcade');
    hp.channel.other = channel;
    channel.other = hp.channel;
    gp.ondatachannel({ channel });
    hp.channel.readyState = channel.readyState = 'open';
    hp.channel.onopen(); channel.onopen();
    assert.equal(host.members.length, 3, 'rejoining does not create a fourth seat');
    assert.equal(first.guest.activeGame.id, 'catan', 'the island reaches a rejoined guest');
    assert.deepEqual(first.guest.activeGame.playerIds, host.activeGame.playerIds);
    assert.equal(first.guest.members.find(member => member.id === second.guest.peerId).connected, false);
    assert.doesNotThrow(() => first.guest.sendAction({ type: 'ct-sync' }));
    assert.throws(() => first.guest.sendAction({ type: 'ct-request' }), /disconnected/);
  } finally {
    first.guest.close();
    second.guest.close();
    host.close();
  }
});

test('host tab checkpoint preserves the Catan island, roster and standings without treating guests as connected', async () => {
  const previous = globalThis.sessionStorage;
  const saved = new Map();
  globalThis.sessionStorage = {
    setItem(key, value) { saved.set(key, value); },
    getItem(key) { return saved.get(key) ?? null; },
    removeItem(key) { saved.delete(key); },
  };
  const host = new MultiplayerRoom();
  let recovered;
  try {
    host.createHost('Host');
    const ids = [crypto.randomUUID(), crypto.randomUUID()];
    host.members.push(...ids.map((id, i) => ({
      id, name: `Guest ${i + 1}`, connected: true, admitted: true,
    })));
    host.startGame('catan', [host.peerId, ...ids]);
    const island = newCatan(3);
    host.saveCatan(island);
    const [key, raw] = [...saved.entries()][0];
    const old = JSON.parse(raw);
    saved.set(key, JSON.stringify({
      ...old, version: 1, catanState: old.gameState, gameState: undefined,
    }));
    recovered = new MultiplayerRoom();
    assert.equal(recovered.isRestored, true);
    assert.equal(recovered.activeGame.id, 'catan');
    assert.deepEqual(recovered.activeGame.playerIds, [host.peerId, ...ids]);
    assert.equal(recovered.members[0].connected, true);
    assert.ok(recovered.members.slice(1).every(member => !member.connected));
    assert.equal(validCatanCheckpoint(recovered.savedCatan), true);
    assert.deepEqual(recovered.savedCatan, island);
    assert.equal(recovered.roomId, host.roomId);
  } finally {
    recovered?.close();
    host.close();
    if (previous === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previous;
  }
});

test('a restored host re-invites every original island seat after a tab reload', async () => {
  const previous = globalThis.sessionStorage;
  const saved = new Map();
  globalThis.sessionStorage = {
    setItem(key, value) { saved.set(key, value); },
    getItem(key) { return saved.get(key) ?? null; },
    removeItem(key) { saved.delete(key); },
  };
  const original = new MultiplayerRoom();
  let recovered, first, second, rejoinedFirst, rejoinedSecond;
  try {
    original.createHost('Host');
    first = await connectGuest(original, 'First');
    second = await connectGuest(original, 'Second');
    original.startGame('catan', [original.peerId, first.guest.peerId, second.guest.peerId]);
    const island = newCatan(3);
    island.message = 'Island saved during opening.';
    original.saveCatan(island);
    recovered = new MultiplayerRoom();
    assert.equal(recovered.isRestored, true);
    assert.equal(recovered.members.filter(member => member.connected).length, 1);
    rejoinedFirst = await connectGuest(recovered, 'First', first.guest.peerId);
    assert.equal(recovered.activeGame.id, 'catan');
    assert.equal(rejoinedFirst.guest.activeGame.id, 'catan');
    assert.equal(rejoinedFirst.guest.members.find(member => member.id === second.guest.peerId).connected, false);
    rejoinedSecond = await connectGuest(recovered, 'Second', second.guest.peerId);
    assert.deepEqual(recovered.savedCatan, island);
    assert.deepEqual(recovered.activeGame.playerIds, original.activeGame.playerIds);
    assert.equal(recovered.members.length, 3);
    assert.ok(recovered.members.every(member => member.connected));
    assert.deepEqual(rejoinedSecond.guest.activeGame.playerIds, original.activeGame.playerIds);
    assert.doesNotThrow(() => recovered.sendAction({ type: 'ct-sync' }));
    island.winner = 0;
    assert.equal(validCatanCheckpoint(island), false, 'finished local sessions are not resumed');
    assert.equal(validCatanCheckpoint(island, true), true, 'finished room islands remain recoverable');
  } finally {
    rejoinedFirst?.guest.close();
    rejoinedSecond?.guest.close();
    first?.guest.close();
    second?.guest.close();
    recovered?.close();
    original.close();
    if (previous === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previous;
  }
});

test('every public room game restores a host snapshot and resyncs a returning seat', async () => {
  const previous = globalThis.sessionStorage;
  const saved = new Map();
  globalThis.sessionStorage = {
    setItem(key, value) { saved.set(key, value); },
    getItem(key) { return saved.get(key) ?? null; },
    removeItem(key) { saved.delete(key); },
  };
  try {
    for (const id of ['tictactoe', 'connect-four', 'chess', 'snakes-ladders', 'ludo']) {
      const host = new MultiplayerRoom();
      let original, recovered, returning;
      try {
        host.createHost('Host');
        original = await connectGuest(host, 'Guest');
        host.startGame(id, [host.peerId, original.guest.peerId]);
        const snapshot = { round: 3, marker: id };
        host.saveGame(id, snapshot);
        recovered = new MultiplayerRoom();
        assert.equal(recovered.activeGame.id, id);
        assert.deepEqual(recovered.savedGame, snapshot);
        assert.equal(recovered.members[1].connected, false);
        returning = await connectGuest(recovered, 'Guest', original.guest.peerId);
        const received = [];
        const guestErrors = [];
        returning.guest.on(event => {
          if (event.type === 'action') received.push(event.action);
          if (event.type === 'error') guestErrors.push(event.message);
        });
        returning.guest.sendAction({ type: 'move', cell: 0 });
        assert.match(guestErrors.at(-1), /host must resume the saved game/);
        returning.guest.sendAction({ type: 'room-sync' });
        assert.deepEqual(received.at(-1), { type: 'room-state', state: snapshot });
        assert.equal(recovered.activeGame.playerIds[1], returning.guest.peerId);
        const errors = [];
        recovered.on(event => { if (event.type === 'error') errors.push(event.message); });
        returning.guest.sendAction({ type: 'room-state', state: { marker: 'forged' } });
        assert.match(errors.at(-1), /Only the host/);
        assert.deepEqual(recovered.savedGame, snapshot);
      } finally {
        returning?.guest.close();
        original?.guest.close();
        recovered?.close();
        host.close();
      }
    }
  } finally {
    if (previous === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previous;
  }
});

test('private card game checkpoints remain on the host and never use public state sync', async () => {
  const previous = globalThis.sessionStorage;
  const saved = new Map();
  globalThis.sessionStorage = {
    setItem(key, value) { saved.set(key, value); },
    getItem(key) { return saved.get(key) ?? null; },
    removeItem(key) { saved.delete(key); },
  };
  try {
    for (const id of ['uno', 'crazy-eights']) {
      const host = new MultiplayerRoom();
      let original, recovered, returning;
      try {
        host.createHost('Host');
        original = await connectGuest(host, 'Guest');
        host.startGame(id, [host.peerId, original.guest.peerId]);
        host.saveGame(id, { state: { secret: `host-only-${id}` }, round: 1 });
        recovered = new MultiplayerRoom();
        assert.equal(recovered.activeGame.id, id);
        returning = await connectGuest(recovered, 'Guest', original.guest.peerId);
        assert.equal(returning.hostChannel.sent.includes('host-only'), false);
        assert.throws(() => recovered.sendRoomState(returning.guest.peerId), /Invalid game state recipient/);
      } finally {
        returning?.guest.close();
        original?.guest.close();
        recovered?.close();
        host.close();
      }
    }
  } finally {
    if (previous === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previous;
  }
});

test('a recovering first guest stays usable when a second guest is being invited', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const first = await connectGuest(host, 'First');
  let second;
  try {
    const firstPeer = host.peers.get(first.guest.peerId).pc;
    firstPeer.connectionState = 'disconnected';
    firstPeer.onconnectionstatechange();
    t.mock.timers.tick(7000);
    firstPeer.connectionState = 'connected';
    firstPeer.onconnectionstatechange();
    assert.equal(host.members.find(member => member.id === first.guest.peerId).connected, true,
      'short interruption does not mark a validated guest offline');
    firstPeer.connectionState = 'disconnected';
    firstPeer.onconnectionstatechange();
    t.mock.timers.tick(8000);
    assert.equal(host.members.find(member => member.id === first.guest.peerId).connected, false);
    second = await connectGuest(host, 'Second');
    const secondPeer = host.peers.get(second.guest.peerId).pc;
    assert.equal(host.members.length, 3);
    assert.equal(host.members.find(member => member.id === second.guest.peerId).connected, true);
    assert.equal(host.connectionIssuePeer, first.guest.peerId, 'second guest does not clear first guest warning');
    assert.equal(secondPeer.connectionState, 'new');
    firstPeer.connectionState = 'connected';
    firstPeer.onconnectionstatechange();
    assert.equal(host.members.find(member => member.id === first.guest.peerId).connected, true);
    assert.equal(host.connectionIssue, '');
    assert.equal(first.guest.members.find(member => member.id === first.guest.peerId).connected, true);
    const firstGuestPeer = first.guest.peers.get(host.peerId).pc;
    firstGuestPeer.connectionState = 'disconnected';
    firstGuestPeer.onconnectionstatechange();
    t.mock.timers.tick(8000);
    assert.equal(first.guest.members.find(member => member.id === first.guest.peerId).connected, false);
    firstGuestPeer.connectionState = 'connected';
    firstGuestPeer.onconnectionstatechange();
    assert.equal(first.guest.members.find(member => member.id === first.guest.peerId).connected, true);
    assert.equal(first.guest.connectionIssue, '');
    host.startGame('ludo', [host.peerId, first.guest.peerId, second.guest.peerId]);
    assert.equal(first.guest.activeGame.id, 'ludo');
    assert.equal(second.guest.activeGame.id, 'ludo');
  } finally {
    first.guest.close();
    second?.guest.close();
    host.close();
    t.mock.timers.reset();
  }
});

test('host records each round once, retains results across games, and resets on a new room', () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const guestId = crypto.randomUUID();
  host.members.push({ id: guestId, name: 'Guest', connected: true, admitted: true });
  assert.throws(() => host.recordResult('chess', 0, 'one'), /active game/);
  host.startGame('chess', [host.peerId, guestId]);
  for (const [game, winner, key, error] of [
    ['connect-four', 0, 'one', /active game/], ['chess', 2, 'one', /Winner/],
    ['chess', -1, 'one', /Winner/], ['chess', 0.5, 'one', /Winner/],
    ['chess', [0, 1], 'one', /Winner/],
    ['chess', undefined, 'one', /Winner/], ['chess', 0, '', /Round key/],
    ['chess', 0, {}, /Round key/], ['chess', 0, -1, /Round key/],
    ['chess', 0, Number.MAX_SAFE_INTEGER + 1, /Round key/],
  ]) assert.throws(() => host.recordResult(game, winner, key), error);
  assert.equal(host.recordResult('chess', 0, 'one'), true);
  assert.equal(host.recordResult('chess', 1, 'one'), false, 'retry cannot change the winner');
  assert.equal(host.recordResult('chess', null, 1), true);
  assert.equal(host.recordResult('chess', 1, '1'), true, 'string and integer keys differ');
  assert.deepEqual(host.stats.games, [{ id: 'chess', wins: 2, losses: 2, draws: 2 }]);
  host.returnLobby();
  assert.throws(() => host.recordResult('chess', 0, 'one'), /active game/);
  host.startGame('chess', [host.peerId, guestId]);
  assert.equal(host.recordResult('chess', 1, 'one'), true, 'new game generation reuses local key');
  host.startGame('snakes-ladders', [host.peerId, guestId]);
  assert.equal(host.recordResult('snakes-ladders', null, 'one'), true);
  assert.deepEqual(host.stats.games, [
    { id: 'chess', wins: 3, losses: 3, draws: 2 },
    { id: 'snakes-ladders', wins: 0, losses: 0, draws: 2 },
  ]);
  host.close();
  assert.deepEqual(host.stats, { games: [], players: [] });
  host.createHost('New host');
  assert.deepEqual(host.stats, { games: [], players: [] });
  host.close();
});

test('Business shared solvent leaders win while other seats lose, without changing draws', () => {
  const host = new MultiplayerRoom();
  host.createHost('Host');
  const otherIds = [crypto.randomUUID(), crypto.randomUUID()];
  for (const id of otherIds)
    host.members.push({ id, name: 'Guest', connected: true, admitted: true });
  host.startGame('business', [host.peerId, ...otherIds]);
  for (const invalid of [[0], [0, 0], [0, 3], [0, 1.5], []])
    assert.throws(() => host.recordResult('business', invalid, 'tie'), /Winner/);
  assert.equal(host.recordResult('business', [0, 1], 'tie'), true);
  assert.equal(host.recordResult('business', [1, 2], 'tie'), false);
  assert.deepEqual(host.stats.games, [{ id: 'business', wins: 2, losses: 1, draws: 0 }]);
  assert.deepEqual([host.peerId, ...otherIds].map(id => {
    const { wins, losses, draws } = host.stats.players.find(player => player.id === id);
    return [wins, losses, draws];
  }), [[1, 0, 0], [1, 0, 0], [0, 1, 0]]);
  assert.equal(host.recordResult('business', null, 'next'), true);
  assert.deepEqual(host.stats.games, [{ id: 'business', wins: 2, losses: 1, draws: 3 }]);
  host.close();
});

test('standings sync to guests, reject forged and malformed state, and keep disconnected names', async () => {
  const host = new MultiplayerRoom();
  host.createHost('Captain');
  const { guest, hostChannel, guestChannel } = await connectGuest(host, 'Zed');
  const errors = [];
  host.on((event) => { if (event.type === 'error') errors.push(event.message); });
  guest.on((event) => { if (event.type === 'error') errors.push(event.message); });
  host.startGame('chess', [host.peerId, guest.peerId]);
  assert.throws(() => guest.recordResult('chess', 1, 'g1'), /Only the host/);
  assert.throws(() => guest.recordResult('chess', [0, 1], 'g1'), /Only the host/);
  guestChannel.send(JSON.stringify({
    v: 1, room: host.roomId, id: guest.peerId, request: `${guest.peerId}:100`,
    kind: 'result', game: 'chess', winnerIndex: 1, roundKey: 'g1',
  }));
  assert.match(errors.at(-1), /Guests cannot change room state/);
  assert.deepEqual(host.stats.players, []);
  host.recordResult('chess', 1, 'g1');
  assert.deepEqual(guest.stats, host.stats);
  assert.equal(guest.leaderboard()[0].name, 'Zed');
  const late = await connectGuest(host, 'Late guest');
  assert.deepEqual(late.guest.stats, host.stats, 'late joiners receive prior results');
  const before = structuredClone(guest.stats);
  const valid = JSON.parse(hostChannel.sent);
  const broken = [
    { ...valid, stats: { games: [], players: [{ id: guest.peerId, wins: 1, losses: 0, draws: 0, games: [] }] } },
    { ...valid, stats: { games: [{ id: '__proto__', wins: 1, losses: 0, draws: 0 }], players: [] } },
    { ...valid, stats: { games: [{ id: 'chess', wins: -1, losses: 1, draws: 0 }], players: [] } },
    { ...valid, stats: { games: [], players: [{ id: crypto.randomUUID(), wins: 0, losses: 0, draws: 0, games: [] }] } },
    { ...valid, stats: null },
  ];
  const guestPeer = guest.peers.get(host.peerId);
  for (const [index, state] of broken.entries()) {
    state.request = `${host.peerId}:${guestPeer.lastRequest + index + 1}`;
    guest.receive(guestPeer, host.peerId, JSON.stringify(state));
    assert.match(errors.at(-1), /Invalid room standings/);
    assert.deepEqual(guest.stats, before);
  }
  hostChannel.close();
  assert.equal(host.members.find((member) => member.id === guest.peerId).connected, false);
  assert.equal(host.leaderboard()[0].name, 'Zed');
  assert.equal(host.leaderboard()[0].connected, false);
  guest.close();
  assert.deepEqual(guest.stats, { games: [], players: [] });
  const otherHost = new MultiplayerRoom();
  otherHost.createHost('Another host');
  await late.guest.joinInvite(await otherHost.createInvite(), 'Late guest');
  assert.deepEqual(late.guest.stats, { games: [], players: [] }, 'joining a new room discards prior results');
  late.guest.close();
  otherHost.close();
  host.close();
});

test('leaderboard orders ties by losses, draws, name then peer ID; lobby renders standings', () => {
  const host = new MultiplayerRoom();
  host.createHost('Zed');
  const names = ['Amy', 'Bob', 'Bob'];
  const ids = names.map(() => crypto.randomUUID());
  host.members.push(...ids.map((id, index) =>
    ({ id, name: names[index], connected: true, admitted: true })));
  host.startGame('ludo', [host.peerId, ...ids]);
  host.recordResult('ludo', null, 'draw');
  host.recordResult('ludo', 1, 'win');
  assert.deepEqual(host.leaderboard().map((entry) => entry.name), ['Amy', 'Bob', 'Bob', 'Zed']);
  // Identical name and score ties resolve deterministically by peer ID.
  const tied = host.leaderboard().filter((entry) => entry.name === 'Bob');
  assert.deepEqual(tied.map((entry) => entry.id), [...tied.map((entry) => entry.id)].sort());
  const previousDocument = globalThis.document;
  const previousElement = globalThis.Element;
  class ElementStub {
    constructor(tag = 'div') { this.tag = tag; this.children = []; this.attributes = {}; this.textContent = ''; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener() {}
    querySelectorAll() { return []; }
    querySelector() { return null; }
  }
  const text = (node) => node?.textContent + (node?.children ?? []).map(text).join('');
  try {
    globalThis.Element = ElementStub;
    globalThis.document = {
      createElement: (tag) => new ElementStub(tag),
      createTextNode: (value) => new ElementStub(value),
    };
    const container = new ElementStub();
    const unmount = host.mountLobby(container, [{ id: 'ludo', name: 'Ludo', players: { min: 2, max: 4 } }], () => {});
    assert.match(text(container), /Room standings/);
    assert.match(text(container), /Amy · 1 W \/ 0 L \/ 1 D/);
    assert.match(text(container), /Ludo: 1 W \/ 3 L \/ 4 D/);
    assert.match(text(container), /Bob: 0 W \/ 1 L \/ 1 D/);
    unmount();
    const guest = new MultiplayerRoom();
    guest.role = 'guest';
    guest.peerId = ids[0];
    guest.members = structuredClone(host.members);
    guest.stats = structuredClone(host.stats);
    guest.activeGame = structuredClone(host.activeGame);
    const guestContainer = new ElementStub();
    const unmountGuest = guest.mountLobby(guestContainer, [{ id: 'ludo', name: 'Ludo' }], () => {});
    assert.match(text(guestContainer), /Room standings/);
    assert.match(text(guestContainer), /Connected to host\./);
    assert.match(text(guestContainer), /Amy · 1 W \/ 0 L \/ 1 D/);
    guest.connectionIssue = 'Direct connection lost on this device.';
    guest.state();
    assert.match(text(guestContainer), /Direct connection lost on this device/);
    unmountGuest();
    guest.close();
  } finally {
    globalThis.document = previousDocument;
    globalThis.Element = previousElement;
    host.close();
  }
});

test('lobby progressively reveals only the chosen flow and connected room controls', async () => {
  const previousDocument = globalThis.document;
  const previousElement = globalThis.Element;
  const previousLocation = globalThis.location;
  class ElementStub {
    constructor(tag = 'div') {
      this.tag = tag;
      this.children = [];
      this.attributes = {};
      this.textContent = '';
      this.listeners = {};
    }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener(event, handler) { this.listeners[event] = handler; }
    focus() { this.focused = true; }
    select() { this.selected = true; }
    querySelector(selector) {
      return descendants(this).find((node) => selector === '.mp-controls'
        ? node.className === 'mp-controls' : node.attributes.role === 'status') ?? null;
    }
    querySelectorAll(selector) {
      return descendants(this).filter((node) => selector === 'input:checked' && node.tag === 'input' && node.checked);
    }
  }
  const descendants = (node) => [node, ...node.children.flatMap((child) =>
    child instanceof ElementStub ? descendants(child) : [])];
  const visible = (node) => descendants(node).map((child) => child.textContent).join(' ');
  const button = (node, label) => {
    const found = descendants(node).find((child) => child.tag === 'button' && child.textContent === label);
    assert.ok(found, `${label} should be visible`);
    return found;
  };
  const field = (node, label) => {
    const found = descendants(node).find((child) => child.tag === 'label' &&
      child.children.some((part) => part.textContent === label));
    assert.ok(found, `${label} should be visible`);
    return found.children.find((child) => child.tag === 'input');
  };
  // Node 21+ exposes a built-in sessionStorage that survives between tests. Rooms
  // persist checkpoints there, so isolate the lobby flow with an empty stub like
  // the checkpoint tests do; otherwise a restored room replaces the join view.
  const previousStorage = globalThis.sessionStorage;
  const storage = new Map();
  globalThis.sessionStorage = {
    setItem(key, value) { storage.set(key, String(value)); },
    getItem(key) { return storage.get(key) ?? null; },
    removeItem(key) { storage.delete(key); },
  };
  const host = new MultiplayerRoom();
  const guest = new MultiplayerRoom();
  try {
    globalThis.Element = ElementStub;
    globalThis.document = {
      createElement: (tag) => new ElementStub(tag),
      createTextNode: (value) => Object.assign(new ElementStub('#text'), { textContent: value }),
    };
    const catalog = [
      { id: 'chess', name: 'Chess', players: { min: 2, max: 2 } },
      { id: 'catan', name: 'Island Charter', players: { min: 3, max: 4 } },
    ];
    const hostView = new ElementStub();
    const unmountHost = host.mountLobby(hostView, catalog, () => {});
    button(hostView, 'Create a room');
    button(hostView, 'Join a room');
    assert.doesNotMatch(visible(hostView), /Paste invite URL|Paste guest answer URL|Room standings|Create guest invite/);
    await button(hostView, 'Create a room').listeners.click();
    assert.doesNotMatch(visible(hostView), /Scan invite QR|Accept answer/);
    field(hostView, 'Your name').value = 'Host';
    await button(hostView, 'Create room').listeners.click();
    assert.doesNotMatch(visible(hostView), /Chess \(2–2 players\)|Room standings|Invite another guest/);
    button(hostView, 'Scan answer QR');
    button(hostView, 'Copy link');
    assert.equal(button(hostView, 'Share invitation').className, 'mp-primary');
    assert.equal(button(hostView, 'Accept answer').className, 'mp-primary');
    const shareOptions = descendants(hostView).find(node => node.className === 'mp-help mp-share-options');
    assert.equal(shareOptions.open, false, 'QR and raw-link options start collapsed');
    shareOptions.open = true;
    shareOptions.listeners.toggle();
    assert.ok(descendants(hostView).some(node => node.tag === 'img' && node.className === 'mp-qr'));
    const invite = descendants(hostView).find((node) => node.tag === 'textarea').value;
    globalThis.location = new URL(invite);
    const guestView = new ElementStub();
    const unmountGuest = guest.mountLobby(guestView, catalog, () => {});
    button(guestView, 'Join and create answer');
    assert.doesNotMatch(visible(guestView), /Create a room|Paste guest answer URL|Room standings/);
    field(guestView, 'Your name').value = 'Guest';
    await button(guestView, 'Join and create answer').listeners.click();
    const answer = descendants(guestView).find((node) => node.tag === 'textarea').value;
    button(guestView, 'Copy link');
    assert.equal(button(guestView, 'Send answer to host').className, 'mp-primary');
    await button(guestView, 'Send answer to host').listeners.click();
    const manual = descendants(guestView).find(node => node.tag === 'textarea');
    assert.match(manual.value, /Guest is ready to join/);
    assert.ok(manual.value.endsWith(answer));
    assert.equal(manual.selected, true);
    assert.equal(descendants(guestView).find(node => node.className === 'mp-help mp-share-options').open, true);
    guest.state();
    const refreshedManual = descendants(guestView).find(node => node.tag === 'textarea');
    assert.equal(refreshedManual.value, manual.value, 'manual invitation survives room updates');
    await button(guestView, 'Copy link').listeners.click();
    assert.equal(refreshedManual.value, answer, 'raw-link copying remains separate from message sharing');
    field(hostView, 'Paste guest answer URL').value = answer;
    await button(hostView, 'Accept answer').listeners.click();
    assert.doesNotMatch(visible(hostView), /Paste guest answer URL|Room standings|Chess \(2–2 players\)|Invite another guest|Create guest invite/);
    assert.match(visible(hostView), /Keep this tab open while the guest connects/);
    host.connectionProblem('Guest admitted, but no direct connection yet.', guest.peerId);
    assert.equal(button(hostView, 'Reconnect Guest').className, 'mp-primary',
      'a stalled connection exposes recovery instead of leaving the lobby stuck');
    const hp = FakePeer.instances.at(-2);
    const gp = FakePeer.instances.at(-1);
    const guestChannel = new FakeChannel('arcade');
    hp.channel.other = guestChannel;
    guestChannel.other = hp.channel;
    gp.ondatachannel({ channel: guestChannel });
    hp.channel.readyState = guestChannel.readyState = 'open';
    hp.channel.onopen();
    guestChannel.onopen();
    button(hostView, 'Chess (2–2 players)');
    assert.doesNotMatch(visible(hostView), /Island Charter \(3–4 players\)/);
    const roomAccess = () => descendants(hostView).find(node => node.className === 'mp-help mp-access');
    roomAccess().children[0].listeners.click();
    host.state();
    assert.equal(roomAccess().open, true, 'opening options survives a room update before the native toggle event');
    roomAccess().children[0].listeners.click();
    host.state();
    assert.equal(roomAccess().open, false, 'closing options survives the same immediate update');
    host.preferredGame = 'catan';
    host.state();
    assert.match(visible(hostView), /Island Charter needs 3–4 players/);
    assert.equal(button(hostView, 'Invite another guest').className, 'mp-primary');
    assert.equal(button(hostView, 'Chess (2–2 players)').className, 'mp-secondary');
    const firstSeat = descendants(hostView).find(node => node.tag === 'input' && node.value === guest.peerId);
    assert.equal(firstSeat.checked, true);
    firstSeat.checked = false;
    firstSeat.listeners.change();
    assert.doesNotMatch(visible(hostView), /Chess \(2–2 players\)/);
    assert.doesNotMatch(visible(guestView), /Answer for host|Copy link/);
    assert.doesNotMatch(visible(hostView), /Room standings/);
    const createInvite = host.createInvite.bind(host);
    let releaseInvite, markPrepared;
    const prepared = new Promise(resolve => { markPrepared = resolve; });
    host.createInvite = async id => {
      const url = await createInvite(id);
      const release = new Promise(resolve => { releaseInvite = resolve; });
      host.state();
      markPrepared();
      await release;
      return url;
    };
    const creating = button(hostView, 'Invite another guest').listeners.click();
    await prepared;
    assert.match(visible(hostView), /Preparing a unique invite/);
    assert.doesNotMatch(visible(hostView), /Share invitation|Accept answer|Paste guest answer URL/);
    assert.ok(!descendants(hostView).some(node => node.tag === 'textarea'),
      'an old invite must not appear while another guest’s invite is being generated');
    releaseInvite();
    await creating;
    host.createInvite = createInvite;
    button(hostView, 'Accept answer');
    assert.equal(descendants(hostView).find(node => node.className === 'mp-help mp-share-options').open, true,
      'expanded auxiliary sections survive room updates');
    assert.doesNotMatch(visible(hostView), /Chess \(2–2 players\)/);
    assert.doesNotMatch(visible(hostView), /Invite another guest/);
    // The host checkpoint is in the stub; clear it so secondGuest starts as a fresh joiner.
    storage.clear();
    const secondGuest = new MultiplayerRoom();
    const secondView = new ElementStub();
    try {
      const secondInvite = descendants(hostView).find(node => node.tag === 'textarea').value;
      globalThis.location = new URL(secondInvite);
      const unmountSecond = secondGuest.mountLobby(secondView, catalog, () => {});
      field(secondView, 'Your name').value = 'Third';
      await button(secondView, 'Join and create answer').listeners.click();
      field(hostView, 'Paste guest answer URL').value =
        descendants(secondView).find(node => node.tag === 'textarea').value;
      await button(hostView, 'Accept answer').listeners.click();
      assert.doesNotMatch(visible(hostView), /Guest connected\. Select seats and start a game/);
      hp.channel.close();
      guestChannel.close();
      assert.equal(button(hostView, 'Reconnect Guest').className, 'mp-primary',
        'another offline seat remains recoverable while this answer connects');
      hp.channel.readyState = guestChannel.readyState = 'open';
      hp.channel.onopen();
      guestChannel.onopen();
      const secondHostPeer = FakePeer.instances.at(-2);
      const secondGuestPeer = FakePeer.instances.at(-1);
      const secondChannel = new FakeChannel('arcade');
      secondHostPeer.channel.other = secondChannel;
      secondChannel.other = secondHostPeer.channel;
      secondGuestPeer.ondatachannel({ channel: secondChannel });
      secondHostPeer.channel.readyState = secondChannel.readyState = 'open';
      secondHostPeer.channel.onopen();
      secondChannel.onopen();
      assert.equal(descendants(hostView).find(node => node.tag === 'input' && node.value === guest.peerId).checked, false,
        'a deliberately excluded guest stays unselected');
      assert.equal(descendants(hostView).find(node => node.tag === 'input' && node.value === secondGuest.peerId).checked, true,
        'new guests are selected on arrival');
      const reselect = descendants(hostView).find(node => node.tag === 'input' && node.value === guest.peerId);
      reselect.checked = true;
      reselect.listeners.change();
      button(hostView, 'Island Charter (3–4 players)');
      assert.equal(button(hostView, 'Island Charter (3–4 players)').className, 'mp-primary');
      assert.doesNotMatch(visible(hostView), /Chess \(2–2 players\)/);
      await button(hostView, 'Island Charter (3–4 players)').listeners.click();
      assert.deepEqual(host.activeGame.playerIds, [host.peerId, guest.peerId, secondGuest.peerId]);
      assert.equal(secondGuest.activeGame.id, 'catan');
      assert.doesNotMatch(visible(hostView), /Invite another guest|Choose a game/);
      assert.match(visible(guestView), /Your game is ready/);
      hp.channel.close();
      guestChannel.close();
      await button(hostView, 'Reconnect Guest').listeners.click();
      assert.match(visible(hostView), /original name: Guest/);
      assert.match(visible(hostView), /play resumes when everyone reconnects/);
      assert.doesNotMatch(visible(hostView), /I’ll connect us and start the game/);
      const reconnectInvite = descendants(hostView).find(node => node.tag === 'textarea').value;
      field(hostView, 'Paste guest answer URL').value = await guest.joinInvite(reconnectInvite, 'Guest');
      await button(hostView, 'Accept answer').listeners.click();
      const reconnectHostPeer = FakePeer.instances.at(-2);
      const reconnectGuestPeer = FakePeer.instances.at(-1);
      const reconnectChannel = new FakeChannel('arcade');
      reconnectHostPeer.channel.other = reconnectChannel;
      reconnectChannel.other = reconnectHostPeer.channel;
      reconnectGuestPeer.ondatachannel({ channel: reconnectChannel });
      reconnectHostPeer.channel.readyState = reconnectChannel.readyState = 'open';
      reconnectHostPeer.channel.onopen();
      reconnectChannel.onopen();
      assert.equal(guest.activeGame.id, 'catan');
      host.returnLobby();
      const seat = descendants(hostView).find(node => node.tag === 'input' && node.value === secondGuest.peerId);
      seat.checked = false;
      seat.listeners.change();
      button(hostView, 'Chess (2–2 players)');
      assert.doesNotMatch(visible(hostView), /Island Charter \(3–4 players\)/);
      host.setAdmission(secondGuest.peerId, false);
      assert.match(visible(secondView), /Connected as a spectator/);
      unmountSecond();
    } finally { secondGuest.close(); }
    assert.equal(host.members.find((member) => member.id === guest.peerId).connected, true);
    unmountGuest();
    unmountHost();
  } finally {
    host.close();
    guest.close();
    globalThis.document = previousDocument;
    globalThis.Element = previousElement;
    globalThis.location = previousLocation;
    if (previousStorage === undefined) delete globalThis.sessionStorage;
    else globalThis.sessionStorage = previousStorage;
  }
});

test('leaderboard prioritizes wins, then fewer losses, then more draws', () => {
  const room = new MultiplayerRoom();
  room.createHost('One');
  const ids = Array.from({ length: 3 }, () => crypto.randomUUID());
  room.members.push(...ids.map((id, index) => ({
    id, name: ['Two', 'Three', 'Four'][index], connected: true, admitted: true,
  })));
  room.stats.players = [
    { id: room.peerId, wins: 2, losses: 9, draws: 0, games: [] },
    { id: ids[0], wins: 1, losses: 2, draws: 1, games: [] },
    { id: ids[1], wins: 1, losses: 1, draws: 0, games: [] },
    { id: ids[2], wins: 1, losses: 1, draws: 2, games: [] },
  ];
  assert.deepEqual(room.leaderboard().map(({ name, rank }) => [name, rank]),
    [['One', 1], ['Four', 2], ['Three', 3], ['Two', 4]]);
  room.close();
});

test('every timed-out seat remains recoverable when another handshake times out', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const previousDocument = globalThis.document;
  const previousElement = globalThis.Element;
  class ElementStub {
    constructor(tag = 'div') { this.tag = tag; this.children = []; this.attributes = {}; }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = [...nodes]; }
    setAttribute(key, value) { this.attributes[key] = value; }
    addEventListener() {}
  }
  const descendants = node => [node, ...node.children.flatMap(descendants)];
  const host = new MultiplayerRoom();
  const first = new MultiplayerRoom();
  const second = new MultiplayerRoom();
  let unmount;
  try {
    globalThis.Element = ElementStub;
    globalThis.document = {
      createElement: tag => new ElementStub(tag),
      createTextNode: text => Object.assign(new ElementStub('#text'), { textContent: text }),
    };
    host.createHost('Host');
    const container = new ElementStub();
    unmount = host.mountLobby(container, [], () => {});
    await host.acceptAnswer(await first.joinInvite(await host.createInvite(), 'First'));
    t.mock.timers.tick(10000);
    await host.acceptAnswer(await second.joinInvite(await host.createInvite(), 'Second'));
    t.mock.timers.tick(10000);
    assert.equal(host.peers.get(first.peerId).connectionTimedOut, true);
    assert.equal(host.peers.get(second.peerId).connectionTimedOut, false);
    let buttons = descendants(container).filter(node => node.tag === 'button').map(node => node.textContent);
    assert.ok(buttons.includes('Reconnect First'));
    assert.ok(!buttons.includes('Reconnect Second'));
    t.mock.timers.tick(10000);
    assert.equal(host.connectionIssuePeer, second.peerId, 'the shared warning now belongs to the second seat');
    buttons = descendants(container).filter(node => node.tag === 'button').map(node => node.textContent);
    assert.ok(buttons.includes('Reconnect First'), 'the first timeout must not become a fresh handshake');
    assert.ok(buttons.includes('Reconnect Second'));
  } finally {
    unmount?.();
    first.close();
    second.close();
    host.close();
    globalThis.document = previousDocument;
    globalThis.Element = previousElement;
  }
});
