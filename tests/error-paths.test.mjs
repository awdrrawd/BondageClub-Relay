import test from 'node:test';
import assert from 'node:assert/strict';
import {createMonitor} from '../src/_monitor.js';
import {gameLinks, gameLinkStatus, parseGameLinks} from '../src/_game-links.js';
import worker from '../src/worker.js';

// Failure paths: every one must give a distinguishable reason AND leave a classified log line, without secrets.
function spyLogs(t) {
  const logs = [];
  for (const level of ['warn', 'error']) t.mock.method(console, level, (...args) => logs.push({level, event: args[0], fields: args[1] ?? {}}));
  return logs;
}
const noSecrets = (logs, ...secrets) => { const text = JSON.stringify(logs); for (const secret of secrets) assert.ok(!text.includes(secret), secret); };

const now = Date.parse('2026-09-13T12:00:00Z');
const env = {MONITOR_ENABLED:'true', MONITOR_ACCOUNT_ID:'a'.repeat(32), MONITOR_API_TOKEN:'private-token', MONITOR_SCRIPT_NAME:'private-script'};
const ask = monitor => monitor(new Request('https://site.example/api/monitor'), env, 'Relay').then(response => response.json());
const isHistory = init => JSON.parse(init.body).query.startsWith('query History');
const timeoutError = () => new DOMException('The operation timed out.', 'TimeoutError');

test('monitor: a timeout is reported as timeout, a failed connection as network', async t => {
  const logs = spyLogs(t);
  for (const [error, reason] of [[timeoutError(), 'timeout'], [new TypeError('fetch failed private-token'), 'network']]) {
    const monitor = createMonitor({clock:() => now, fetcher:async (url, init) => { throw error; }});
    const data = await ask(monitor);
    assert.deepEqual([data.state, data.reason], ['unavailable', reason]);
    assert.ok(logs.some(log => log.event === '[monitor] analytics query failed' && log.fields.reason === reason && log.level === 'warn'), reason);
  }
});

test('monitor: a failure outside the guarded steps becomes unavailable/internal, is logged, and does not poison later requests', async t => {
  const logs = spyLogs(t);
  let clock = now, calls = 0;
  const digest = t.mock.method(globalThis.crypto.subtle, 'digest', async () => { throw new Error('digest exploded'); });
  const monitor = createMonitor({clock:() => clock, fetcher:async (url, init) => {
    calls++;
    return isHistory(init) ? Response.json({errors:[{message:'no history'}]}) : Response.json({data:{viewer:{accounts:[{total:[], today:[], hours:[]}]}}});
  }});
  const failed = await ask(monitor);
  assert.deepEqual([failed.state, failed.reason], ['unavailable', 'internal']);
  assert.equal(calls, 0, 'nothing was queried');
  const entry = logs.find(log => log.event === '[monitor] unexpected failure');
  assert.equal(entry.level, 'error');
  assert.equal(entry.fields.errorMessage, 'digest exploded');
  digest.mock.restore();
  clock += 301000; // past the cached failure
  assert.equal((await ask(monitor)).state, 'no_data', 'pending was cleared and the monitor recovers');
});

test('monitor: cache read and write failures are logged and never fatal', async t => {
  const logs = spyLogs(t);
  globalThis.caches = {default:{match:async () => { throw new Error('cache read boom'); }, put:async () => { throw new Error('cache write boom'); }}};
  t.after(() => { delete globalThis.caches; });
  const monitor = createMonitor({clock:() => now, fetcher:async (url, init) => isHistory(init) ? Response.json({errors:[{message:'x'}]}) : Response.json({data:{viewer:{accounts:[{total:[{sum:{requests:1, errors:0}}], today:[], hours:[]}]}}})});
  assert.equal((await ask(monitor)).state, 'ready');
  const events = logs.map(log => log.event);
  assert.ok(events.includes('[monitor] cache read failed') && events.includes('[monitor] cache write failed'));
  noSecrets(logs, 'private-token');
});

test('monitor: logs carry the classified reason but never the token, account or script', async t => {
  const logs = spyLogs(t);
  const monitor = createMonitor({clock:() => now, fetcher:async () => Response.json({errors:[{message:'not authorized private-token private-script ' + env.MONITOR_ACCOUNT_ID}]})});
  assert.equal((await ask(monitor)).reason, 'authorization');
  assert.ok(logs.some(log => log.fields.reason === 'authorization'));
  noSecrets(logs, 'private-token', 'private-script', env.MONITOR_ACCOUNT_ID);
});

// Minimal stand-in for HTMLRewriter: the real one only exists in the Workers runtime.
const rewriter = ({fail = false} = {}) => class { on() { return this; } transform(response) { if (fail) throw new Error('malformed html'); return {arrayBuffer:async () => new ArrayBuffer(0)}; } };
const html = body => new Response(body, {headers:{'Content-Type':'text/html'}});
const directory = (fetcher, options = {}) => gameLinks(new Request('https://relay.example/api/game-links'), {fetcher, cache:null, Rewriter:rewriter(), ...options}).then(response => response.json());

test('game-links: every way the directory can fail gives its own reason, with the fallback still served', async t => {
  const logs = spyLogs(t);
  const cases = {
    http:      async () => new Response('down', {status:503}),
    not_html:  async () => new Response('{}', {headers:{'Content-Type':'application/json'}}),
    timeout:   async () => { throw timeoutError(); },
    network:   async () => { throw new TypeError('fetch failed'); },
    too_large: async () => html('x'.repeat(512 * 1024 + 1)),
    no_links:  async () => html('<p>nothing here</p>'),
    internal:  async () => ({ok:true, headers:null}), // our own code meets an unexpected shape
  };
  for (const [reason, fetcher] of Object.entries(cases)) {
    const data = await directory(fetcher);
    assert.equal(data.reason, reason);
    assert.equal(data.mode, 'configured', 'fallback entries are still served: ' + reason);
    const entry = logs.findLast(log => log.event === '[game-links] directory refresh failed; using fallback');
    assert.equal(entry.fields.reason, reason);
    assert.equal(entry.level, reason === 'internal' ? 'error' : 'warn', reason);
  }
  assert.equal((await directory(async () => html('<a href="https://www.bondageprojects.com/R200/BondageClub/">A</a>'), {Rewriter:rewriter({fail:true})})).reason, 'parse');
});

test('game-links: a corrupt last-good backup is logged and the stale reason survives', async t => {
  const logs = spyLogs(t);
  const store = new Map();
  const cache = {match:async request => store.get(new URL(request.url).pathname)?.clone(), put:async (request, response) => { store.set(new URL(request.url).pathname, response); }};
  store.set('/api/game-links/last-good', new Response('{not json'));
  const data = await directory(async () => new Response('', {status:502}), {cache});
  assert.equal(data.reason, 'http');
  assert.equal(data.mode, 'configured');
  assert.ok(logs.some(log => log.event === '[game-links] invalid last-good backup'));
  const good = {mode:'official', links:[], updatedAt:new Date().toISOString()};
  store.set('/api/game-links/last-good', Response.json(good));
  const stale = await directory(async () => { throw timeoutError(); }, {cache});
  assert.deepEqual([stale.mode, stale.reason], ['stale', 'timeout']);
});

const probe = (fetcher, options = {}) => gameLinkStatus(new Request('https://relay.example/api/game-link-status?url=' + encodeURIComponent('https://www.bondage-asia.com/club/R999/') + '&n=' + Math.random()), {fetcher, cache:null, Rewriter:rewriter(), ...options}).then(response => response.json());

test('game-link-status: too large, parse, timeout, network, bad redirect and internal are told apart', async t => {
  const logs = spyLogs(t);
  const cases = [
    ['too_large', async () => html('x'.repeat(512 * 1024 + 1))],
    ['parse', async () => html('<title>x</title>'), {Rewriter:rewriter({fail:true})}],
    ['timeout', async () => { throw timeoutError(); }],
    ['network', async () => { throw new TypeError('fetch failed'); }],
    ['redirect', async () => new Response(null, {status:302, headers:{Location:'http://[bad'}})],
    ['internal', async () => ({status:200, ok:true, headers:null})],
  ];
  for (const [reason, fetcher, options] of cases) {
    const data = await probe(fetcher, options);
    assert.deepEqual([data.state, data.reason], ['unknown', reason]);
    if (reason === 'redirect') continue; // an unusable redirect is an answer, not a failure of the probe
    const entry = logs.findLast(log => log.event === '[game-link-status] probe failed');
    assert.equal(entry.fields.reason, reason);
    assert.equal(entry.level, reason === 'internal' ? 'error' : 'warn', reason);
  }
});

test('parseGameLinks keeps its messages and typed reasons for callers', async () => {
  await assert.rejects(parseGameLinks(html('<p>none</p>'), rewriter()), error => error.message === 'No game links found' && error.reason === 'no_links');
  await assert.rejects(parseGameLinks(html('x'.repeat(512 * 1024 + 1)), rewriter()), error => error.message === 'Page too large' && error.reason === 'too_large');
  await assert.rejects(parseGameLinks(html('<a>'), rewriter({fail:true})), error => error.reason === 'parse' && error.cause?.message === 'malformed html');
});

test('relay: a failed upstream handshake or an unreachable upstream is logged without the visitor Origin', async t => {
  const logs = spyLogs(t);
  const origin = 'https://www.bondage-europe.com';
  const upgrade = () => new Request('https://relay.example/socket.io/prod/?EIO=4&transport=websocket', {headers:{Upgrade:'websocket', Origin:origin}});
  const fetchMock = t.mock.method(globalThis, 'fetch', async () => new Response('no upgrade', {status:503}));
  assert.equal((await worker.fetch(upgrade(), {})).status, 502);
  fetchMock.mock.mockImplementation(async () => { throw new TypeError('connect failed'); });
  assert.equal((await worker.fetch(upgrade(), {})).status, 502);
  const [handshake, unreachable] = logs;
  assert.deepEqual([handshake.level, handshake.event, handshake.fields.status, handshake.fields.path], ['warn', '[relay] upstream handshake failed', 503, '/socket.io/prod/']);
  assert.deepEqual([unreachable.level, unreachable.event, unreachable.fields.errorName], ['error', '[relay] upstream unreachable', 'TypeError']);
  noSecrets(logs, origin, 'bondage-europe');
});
