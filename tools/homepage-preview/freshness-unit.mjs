// Offline temporal and transaction checks for the exact homepage helpers, with controlled fetch/DOM/clock objects.
// No server, browser, network, application startup or external dependency is used. This does not cover layout.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createHash } from 'node:crypto';
import vm from 'node:vm';
import { readingPage } from '../../src/reading-page.mjs';
import { keptLine } from '../../src/home-lock.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HOME = readFileSync(join(ROOT, 'homepage.html'), 'utf8');
const digest = text => createHash('sha256').update(text).digest('hex');
const REF = '4ef307fae100acf803ca08036ebf68b599891606';
const SERVER_NOW = Date.parse('2026-12-28T12:00:00.000Z');
const between = (start, end) => {
  const first = HOME.indexOf(start), last = HOME.indexOf(end, first + start.length);
  assert(first >= 0 && last > first, `Exact homepage helper range missing: ${start}`);
  assert.equal(HOME.indexOf(start, first + start.length), -1, `Ambiguous homepage helper: ${start}`);
  return HOME.slice(first, last);
};
const declaration = name => {
  const lines = HOME.split('\n').filter(line => line.trimStart().startsWith(`const ${name} = `));
  assert.equal(lines.length, 1, `Exact homepage declaration missing or ambiguous: ${name}`);
  return lines[0];
};

// Executed unchanged from the target HTML: network parsing, staged refresh, atomic commit, elapsed-age helpers,
// the real cycle, principal state/summary rendering, freshness/countdown rendering and the real pause handler.
// Unrelated section renderers and DOM/card plumbing are mocks; they are not evidence of browser/layout behavior.
const helpers = [
  ...['SERVED_BY_AGENT', 'ORIGIN', 'REFRESH_MS', 'TIMEOUT_MS', 'MIN_GAP_MS', 'pad', 'isNum', 'clock', 'parseTime', 'lower', 'sameObservation'].map(declaration),
  between('  function setText(', '  function rebuildKeepingFocus('),
  between('  class ReadError extends Error {}', '  const pick = (field) =>'),
  between('  const TONE = {', '  const DEFS = {'),
  between('  const DQ_REASON = {', '  function currentValue('),
  between('  function setCard(', '  const lower = '),
  between('  const HOME_CYCLE = (() => {', '  function setTile('),
  between('  function seedsReading(', '  // Validators that stand in for a seed:'),
  between('  let lastStatus = null;', '  function renderExplainReading('),
  between('  function renderCycle() {', "  if ('IntersectionObserver' in window)"),
  between('  const ageWords = (ms) =>', "  let pathSel = 'seeds';"),
  between('  let timer = null, lastStart = 0, inFlight = false, paused = false;', '  function schedule()'),
  between("  $('btn-pause').addEventListener('click'", "  if (ON_READING) $('btn-refresh').addEventListener('click'")
].join('\n');

class NodeMock {
  constructor() {
    this.dataset = {}; this.attributes = new Map(); this.textContent = ''; this.disabled = false;
    this.hidden = false; this.listeners = new Map(); this.classList = { add() {}, remove() {}, toggle() {} };
  }
  setAttribute(name, value) { this.attributes.set(name, String(value)); }
  getAttribute(name) { return this.attributes.get(name) ?? null; }
  addEventListener(name, callback) { this.listeners.set(name, callback); }
  replaceChildren(...children) { this.textContent = children.map(child => typeof child === 'string' ? child : child.textContent).join(''); }
  click() { const callback = this.listeners.get('click'); assert(callback, 'Expected real homepage pause handler'); callback({ currentTarget: this }); }
}
const deferred = () => { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; };

function harness({ offsetSeconds = 0, monotonicAvailable = true } = {}) {
  let wall = SERVER_NOW + offsetSeconds * 1000, monotonic = 0, serverElapsed = 0, basisCalls = 0, timerSerial = 0;
  const nodes = new Map(), responses = new Map(), requests = [], rendered = [];
  const node = id => { if (!nodes.has(id)) nodes.set(id, new NodeMock()); return nodes.get(id); };
  class ControlledDate extends Date {
    constructor(...args) { super(...(args.length ? args : [wall])); }
    static now() { return wall; }
  }
  const document = { hidden: false, querySelector(q) { return q === '[data-context]' ? { dataset: { context: 'demos-testnet' } } : null; } };
  const noop = () => {}, given = page => { assert.equal(page, PAGE); rendered.push(JSON.stringify(Object.fromEntries(Object.entries(api.reads).map(([key, r]) => [key, r.data])))); };
  let api;
  const context = {
    Date: ControlledDate, performance: monotonicAvailable ? { now: () => monotonic } : undefined,
    AbortController, location: { hostname: 'fixture.invalid', origin: 'https://fixture.invalid' },
    document, $: node, API10: false, ON_READING: PAGE === '/reading', ON_HOME: PAGE === '/',
    setTimeout() { return ++timerSerial; }, clearTimeout: noop, stopSweep: noop, schedule: noop,
    validatorModel() { return { mode: 'unpublished' }; },
    renderBand: noop, renderLock: noop, loadClosed: noop, renderExplainReading: noop, renderNotices: noop, renderSourceContext: noop, renderWhy: noop,
    applyVersion: noop, renderPop4: noop, renderValidators: noop, renderPaths: noop,
    renderAgreement: noop, render24h: noop, graphs: { render: noop, load: noop }, renderPopulations: noop, renderConsole: noop, renderDahr: noop,
    // What the page's own sections were given in one commit: the condition records on the homepage, the sources on /reading.
    renderIncidents() { given('/'); }, renderSources() { given('/reading'); },
    blip: noop, pulse: noop,
    el(tag, props) { const result = new NodeMock(); result.textContent = props?.text ?? ''; return result; },
    renderOpeningBasis() { basisCalls++; },
    async fetch(path, options) {
      const key = new URL(path, 'https://fixture.invalid').pathname.split('/')[1];
      const request = { key, path, options, jsonRead: false }; requests.push(request);
      const entry = responses.get(key);
      assert(entry, `Provide a fixture response for ${key} before reading`);
      let body = typeof entry.value === 'function' ? await entry.value() : entry.value;
      if (Object.prototype.toString.call(body) === '[object Error]') throw body;
      return { ok: (entry.status ?? 200) < 400, status: entry.status ?? 200,
        headers: { get: name => name.toLowerCase() === 'age' && entry.ageHeader != null ? String(entry.ageHeader) : null },
        async json() { request.jsonRead = true; if (entry.jsonError) throw new SyntaxError('fixture invalid JSON'); return { context: 'demos-testnet', ...JSON.parse(JSON.stringify(body)) }; } };   // as the agent sends it
    }
  };
  api = vm.runInNewContext(helpers + '\n({ reads, getJSON, refresh, commitReads, observationAge, renderCycle, renderFreshness, renderCountdown, cycle, ReadError, state: () => ({paused, pauseRevision, inFlight}) });', context,
    { filename: 'homepage-extracted-freshness.js', timeout: 1000 });
  return {
    api, node, document, rendered,
    now: () => wall, serverNow: () => SERVER_NOW + serverElapsed,
    response(value, key = 'organism', options = {}) { responses.set(key, { value, ...options }); },
    advance(ms, wallStep = ms) { wall += wallStep; monotonic += ms; serverElapsed += ms; },
    sleep(ms) { wall += ms; serverElapsed += ms; }, // Simulate a platform whose performance.now() stops in sleep.
    pause() { node('btn-pause').click(); },
    render() { api.renderFreshness(); api.renderCountdown(); },
    age() { return api.observationAge(api.reads.organism); },
    requests: key => requests.filter(request => request.key === key),
    basisCalls: () => basisCalls
  };
}

const reading = (h, age = 12, extra = {}) => ({
  observed_at: new Date(h.serverNow() - age * 1000).toISOString(), staleness_seconds: age,
  status: 'stable', trend: 'stable', risk: 'low', confidence: 'clear', data_quality: 'sufficient', agreement: 'strong',
  active_incidents: 0, active_public_conditions: 0, data_quality_reason: 'sufficient',
  summary: 'Fixture summary.', api_version: '1.2', ...extra
});
async function settleUntil(predicate, message = 'Expected asynchronous stage to settle') {
  for (let i = 0; i < 80; i++) { if (predicate()) return; await Promise.resolve(); }
  assert.fail(message);
}
async function load(h, body = reading(h), options = {}) {
  h.response(body, 'organism', options);
  const revision = h.api.state().pauseRevision, result = await h.api.refresh('organism');
  assert.equal(h.api.commitReads({ organism: result }, revision), true);
  h.api.renderCycle(); h.api.renderCountdown(); return h.api.reads.organism.data;
}
async function failRead(h, initial = false) {
  h.response(null, 'organism', { status: 503 });
  const revision = h.api.state().pauseRevision, result = await h.api.refresh('organism');
  assert.equal(result.ok, false); assert.equal(h.api.commitReads({ organism: result }, revision), true);
  h.api.renderCycle(); h.api.renderCountdown(); if (initial) assert.equal(h.api.reads.organism.data, null);
}
const visible = h => ({ status: h.node('status-value').textContent, band: h.node('band-status').textContent, summary: h.node('summary').textContent,
  clock: h.node('obs-at').textContent, live: h.node('live-text').textContent, label: h.node('live').getAttribute('aria-label') });
const notLive = h => { assert.notEqual(h.node('live').dataset.state, 'live'); assert(!/^LIVE(?:\b|\s)/.test(h.node('live-text').textContent)); };
let passed = 0, failed = 0, PAGE = '/reading';
// One script runs the homepage and /reading, so every case runs as each of them.
async function check(name, run) {
  for (PAGE of ['/', '/reading']) {
    try { await run(); passed++; console.log('  ok   [' + PAGE + '] ' + name); }
    catch (error) { failed++; console.error('  FAIL [' + PAGE + '] ' + name + ': ' + error.message); }
  }
}
console.log(`Target: ${REF} + Stage 1 R3 homepage.html SHA-256 ${digest(HOME)}`);
console.log(`Test file SHA-256: ${digest(readFileSync(fileURLToPath(import.meta.url)))}`);

for (const seconds of [299, 300, 301, 401]) {
  await check(`Boundary ${seconds}s uses server age plus elapsed time and the exact 300s limit`, async () => {
    const h = harness(); const body = reading(h, seconds); await load(h, body);
    assert.equal(h.age(), seconds * 1000); assert.equal(h.node('live').dataset.state, seconds <= 300 ? 'live' : 'stale');
    assert.equal(h.node('panel').dataset.snapshot, String(seconds > 300)); assert.equal(h.node('panel').dataset.current, String(seconds <= 300));
    assert.equal(h.node('band-status').textContent, seconds > 300 ? 'Was stable' : 'stable');
    if (seconds > 300) assert.equal(h.node('band-ind').dataset.tone, 'unknown');
    assert(h.node('obs-at').textContent.startsWith(`Observed ${body.observed_at.slice(11, 19)}\u00a0UTC`));
  });
}
await check('The observation clock keeps UTC and each age unit/ago joined with actual nonbreaking spaces', async () => {
  const h = harness(); await load(h);
  const text = h.node('obs-at').textContent;
  assert.equal(text, 'Observed 11:59:48\u00a0UTC · 12\u00a0s\u00a0ago');
  assert.equal(text.replace(/\u00a0/g, ' '), 'Observed 11:59:48 UTC · 12 s ago');
});
for (const [name, value] of [['missing', undefined], ['null', null], ['invalid', 'not-an-ISO-time']]) {
  await check(`${name} observed_at cannot become LIVE from staleness_seconds=0`, async () => {
    const h = harness(); await load(h, reading(h, 0, { observed_at: value }));
    assert.equal(h.age(), null); assert.equal(h.node('live').dataset.state, 'unknown'); notLive(h);
    assert.equal(h.node('panel').dataset.current, 'false'); assert.equal(h.node('obs-at').textContent, 'Observation time not reported');
  });
}
for (const [name, value] of [['missing', undefined], ['null', null], ['negative', -1], ['string', '12'], ['invalid', NaN]]) {
  await check(`${name} server age remains unknown despite a valid observation timestamp`, async () => {
    const h = harness(); await load(h, reading(h, 12, { staleness_seconds: value }));
    assert.equal(h.age(), null); assert.equal(h.node('live').dataset.state, 'unknown'); notLive(h); assert.match(h.node('obs-at').textContent, /age\u00a0unknown/);
  });
}
await check('Client clock offsets -60,-14,0,+300s produce identical freshness labels and absolute observation clocks', async () => {
  const outputs = [];
  const body = reading(harness());
  for (const offsetSeconds of [-60, -14, 0, 300]) {
    const h = harness({ offsetSeconds }); await load(h, body); assert.equal(h.age(), 12000); outputs.push(visible(h));
    h.advance(289000); h.render(); assert.equal(h.age(), 301000); assert.equal(h.node('live').dataset.state, 'stale');
  }
  outputs.forEach(output => assert.deepEqual(output, outputs[0]));
});
await check('A valid server timestamp ahead of the device clock uses the supplied server age without guessing clock skew', async () => {
  const h = harness({ offsetSeconds: -3600 }); await load(h, reading(h, 12));
  assert.equal(h.age(), 12000); assert.equal(h.node('live-text').textContent, 'LIVE · 12 s');
});
await check('No observation and no completed request have no invented observation time', async () => {
  const h = harness(); h.render(); notLive(h);
  assert.equal(h.node('obs-at').textContent, ''); // Before a committed read the SSR/placeholder clock is preserved.
  await load(h, reading(h, 0, { observed_at: null, data_quality_reason: 'no_observation', status: 'unknown' }));
  assert.equal(h.node('live-text').textContent, 'NO OBSERVATION'); assert.equal(h.age(), null); notLive(h);
});
await check('An old timestamp does not override the server age on a first response using an unrelated device clock', async () => {
  const h = harness(); await load(h, reading(h, 401, { staleness_seconds: 12 }));
  assert.equal(h.age(), 12000); assert.equal(h.node('live').dataset.state, 'live');
});
for (const cacheSeconds of [0, 5, 301]) {
  await check(`First response includes HTTP Age=${cacheSeconds}s without capping at the five-second cache policy`, async () => {
    const h = harness(); await load(h, reading(h, 0), { ageHeader: cacheSeconds });
    assert.equal(h.age(), cacheSeconds * 1000); assert.equal(h.node('live').dataset.state, cacheSeconds <= 300 ? 'live' : 'stale');
    assert.equal(h.requests('organism')[0].options.cache, 'no-store');
  });
}
await check('Missing HTTP Age preserves published age; invalid or negative Age does not invent an offset', async () => {
  for (const ageHeader of [undefined, 'not-a-number', '-5', 'Infinity', '']) {
    const h = harness(); await load(h, reading(h), { ageHeader }); assert.equal(h.age(), 12000);
  }
});
await check('getJSON retains its raw body interface for catalog lookup', async () => {
  const h = harness(); const body = { context: 'demos-testnet', found: true, rows: [] }; h.response(body, 'catalog');
  assert.equal(JSON.stringify(await h.api.getJSON('/catalog/lookup?key=fixture')), JSON.stringify(body));
});
await check('Repeated cached bodies retain elapsed age rather than restarting at receipt', async () => {
  const h = harness(); const body = reading(h); await load(h, body);
  h.advance(100000); await load(h, body); assert.equal(h.age(), 112000);
  h.advance(200000); h.render(); assert.equal(h.age(), 312000); assert.equal(h.node('live').dataset.state, 'stale');
});
await check('Same observation after a server-age decrease cannot reverse the established age', async () => {
  const h = harness(); const body = reading(h); await load(h, body); h.advance(100000);
  await load(h, { ...body, staleness_seconds: 0 }); assert.equal(h.age(), 112000);
});
await check('A genuinely new observation may replace the old snapshot with its own server age', async () => {
  const h = harness(); await load(h); h.advance(401000); await load(h, reading(h, 5));
  assert.equal(h.age(), 5000); assert.equal(h.node('live-text').textContent, 'LIVE · 5 s');
});
await check('Background throttling needs no intermediate timer ticks to become stale', async () => {
  const h = harness(); await load(h); h.document.hidden = true; h.advance(401000); h.render();
  assert.equal(h.age(), 413000); notLive(h); assert.match(h.node('countdown').textContent, /suspended while hidden/);
});
await check('A backward device-clock adjustment retains the elapsed monotonic age', async () => {
  const h = harness(); await load(h); h.advance(1000, -60000); h.render();
  assert.equal(h.age(), 13000); assert.equal(h.node('live-text').textContent, 'LIVE · 13 s');
});
await check('A forward device-clock adjustment conservatively ages the snapshot instead of claiming LIVE', async () => {
  const h = harness(); await load(h); h.advance(1000, 3600000); h.render();
  assert.equal(h.age(), 3612000); assert.equal(h.node('live-text').textContent, 'STALE · 1 h');
  assert.equal(h.node('band-status').textContent, 'Was stable'); assert.equal(h.node('band-ind').dataset.tone, 'unknown'); notLive(h);
});
await check('Correcting a forward wall-clock jump cannot rejuvenate the receipt; a new observation can restore freshness', async () => {
  const h = harness(); await load(h); h.advance(1000, 3600000); h.render(); assert.equal(h.age(), 3612000);
  h.advance(1000, -3598000); h.render(); assert.equal(h.age(), 3612000); notLive(h);
  await load(h, reading(h, 5)); assert.equal(h.age(), 5000); assert.equal(h.node('live-text').textContent, 'LIVE · 5 s');
});
await check('Wall elapsed time remains available when the monotonic clock is unavailable', async () => {
  const h = harness({ monotonicAvailable: false }); await load(h); h.advance(1000); h.render(); assert.equal(h.age(), 13000);
});
for (const mode of ['running', 'paused', 'failed']) {
  await check(`One-hour sleep with stopped performance.now ages the ${mode} snapshot, then a new successful observation restores freshness`, async () => {
    const h = harness(); const original = JSON.stringify(await load(h));
    if (mode === 'paused') h.pause();
    if (mode === 'failed') await failRead(h);
    h.sleep(3600000); h.render();
    assert.equal(h.age(), 3612000); assert.equal(h.node('band-status').textContent, 'Was stable');
    assert.equal(h.node('band-ind').dataset.tone, 'unknown'); assert.equal(h.node('panel').dataset.snapshot, 'true');
    assert.equal(h.node('panel').dataset.current, 'false'); assert.equal(JSON.stringify(h.api.reads.organism.data), original); notLive(h);
    assert.equal(h.node('live').dataset.state, mode === 'paused' ? 'paused' : mode === 'failed' ? 'down' : 'stale');
    const next = reading(h, 5); h.response(next); h.response({ observed_at: next.observed_at, staleness_seconds: 5 }, 'health');
    if (mode === 'paused') { h.pause(); await settleUntil(() => !h.api.state().inFlight); }
    else await h.api.cycle();
    assert.equal(h.age(), 5000); assert.equal(h.node('live-text').textContent, 'LIVE · 5 s');
    assert.equal(h.node('panel').dataset.snapshot, 'false'); assert.equal(h.api.reads.organism.error, null);
  });
}
await check('Pause is immediate and preserves a still-fresh published state as a labeled snapshot', async () => {
  const h = harness(); const data = await load(h); const original = JSON.stringify(data); h.pause();
  assert.equal(h.api.state().paused, true); notLive(h); assert.equal(h.node('live').dataset.state, 'paused');
  assert.equal(h.node('panel').dataset.snapshot, 'true'); assert.match(h.node('countdown').textContent, /^Paused/);
  assert.equal(h.node('lbl-pause').textContent, 'Data refresh: Paused'); assert.equal(h.node('btn-pause').getAttribute('aria-pressed'), 'true');
  assert.equal(JSON.stringify(h.api.reads.organism.data), original);
});
await check('Paused 301s snapshot has a neutral Was label and keeps the age running', async () => {
  const h = harness(); await load(h, reading(h, 299)); h.pause(); h.advance(2000); h.render();
  assert.equal(h.age(), 301000); assert.equal(h.node('band-status').textContent, 'Was stable');
  assert.equal(h.node('band-ind').dataset.tone, 'unknown'); assert.match(h.node('live').getAttribute('aria-label'), /no longer current/);
  assert.match(h.node('countdown').textContent, /no longer current/); notLive(h);
});
for (const age of [12, 413]) {
  await check(`A failed read retains the ${age}s snapshot and exposes failure rather than LIVE`, async () => {
    const h = harness(); const data = await load(h, reading(h, age)); const received = h.api.reads.organism.at;
    await failRead(h); assert.equal(h.api.reads.organism.data, data); assert.equal(h.api.reads.organism.at, received); assert.equal(h.age(), age * 1000);
    assert.equal(h.node('live').dataset.state, 'down'); assert.match(h.node('live-text').textContent, /^READ FAILED/);
    assert.equal(h.node('panel').dataset.snapshot, 'true'); notLive(h);
  });
}
await check('A failed first read never invents a retained observation', async () => {
  const h = harness(); await failRead(h, true); assert.equal(h.age(), null); assert.equal(h.node('live-text').textContent, 'NOT READ'); notLive(h);
});
await check('refresh success and failure are staged without mutating committed reads', async () => {
  const h = harness(); await load(h); const before = JSON.stringify(h.api.reads);
  h.response(reading(h, 1, { status: 'unstable', summary: 'Next summary.' }));
  const success = await h.api.refresh('organism'); assert.equal(success.ok, true); assert.equal(JSON.stringify(h.api.reads), before);
  h.response(null, 'organism', { status: 503 }); const failure = await h.api.refresh('organism');
  assert.equal(failure.ok, false); assert.equal(JSON.stringify(h.api.reads), before);
});
for (const pauseInitial of [false, true]) {
  await check(`Initial SSR header time and accessible name survive a delayed first health read${pauseInitial ? ' and pause' : ''} until atomic commit`, async () => {
    const h = harness(), waiting = deferred();
    const ssrText = 'as of 11:59:48 UTC', ssrLabel = 'as of 11:59:48 UTC: the time of the last completed public observation';
    h.node('status-value').textContent = 'STABLE'; h.node('band-status').textContent = 'stable';
    h.node('summary').textContent = 'Server-filled summary.'; h.node('obs-at').textContent = 'Observed 11:59:48 UTC · not refreshing';
    h.node('live-text').textContent = ssrText; h.node('live').setAttribute('aria-label', ssrLabel);
    h.response(reading(h, 1, { status: 'degraded', summary: 'Next summary.' })); h.response(() => waiting.promise, 'health');
    const pending = h.api.cycle(); await settleUntil(() => h.requests('health').length === 1);
    await settleUntil(() => h.requests('organism')[0]?.jsonRead);
    // Drain the fulfilled organism's cross-realm promise jobs; health remains explicitly unresolved.
    for (let i = 0; i < 12; i++) await Promise.resolve();
    h.advance(4000); h.render();
    const assertSsr = () => {
      assert.equal(h.api.reads.organism.data, null); assert.equal(h.node('status-value').textContent, 'STABLE');
      assert.equal(h.node('band-status').textContent, 'stable'); assert.equal(h.node('summary').textContent, 'Server-filled summary.');
      assert.equal(h.node('obs-at').textContent, 'Observed 11:59:48 UTC · not refreshing');
      assert.equal(h.node('live-text').textContent, ssrText); assert.equal(h.node('live').getAttribute('aria-label'), ssrLabel);
      assert.equal(h.node('rb-live').textContent, ssrText); notLive(h);
    };
    assertSsr(); assert.equal(h.node('live').dataset.state, 'pending');
    if (pauseInitial) { h.pause(); assertSsr(); assert.equal(h.node('live').dataset.state, 'paused'); }
    waiting.resolve({ cohort: 'first' }); await pending;
    if (pauseInitial) {
      assertSsr(); // Completing the pre-pause read cannot replace any part of the server-filled snapshot.
      const next = reading(h, 1, { status: 'degraded', summary: 'Next summary.' });
      h.response(next); h.response({ observed_at: next.observed_at, staleness_seconds: 1 }, 'health');
      h.pause(); assertSsr(); await h.api.cycle();
    }
    assert.equal(h.node('status-value').textContent, 'DEGRADED'); assert.equal(h.node('summary').textContent, 'Next summary.');
    assert.equal(h.age(), pauseInitial ? 1000 : 5000); assert.equal(h.node('live-text').textContent, pauseInitial ? 'LIVE · 1 s' : 'LIVE · 5 s');
    assert.notEqual(h.node('live').getAttribute('aria-label'), ssrLabel);
  });
}

for (const delayed of ['health', 'incidents']) {
  for (const cancel of [false, true]) {
    await check(`${delayed} delayed: tick ${cancel ? 'and pause cancel commit' : 'sees old complete snapshot until atomic commit'}`, async () => {
      const h = harness(), initial = reading(h, 12, { summary: 'Original summary.', active_public_conditions: 1 });
      h.response(initial); h.response({ observed_at: initial.observed_at, staleness_seconds: 12, cohort: 'old' }, 'health');
      h.response({ incidents: [{ id: 'INC-1', status: 'active' }], cohort: 'old' }, 'incidents');
      await h.api.cycle(); const previous = JSON.stringify(h.api.reads), priorView = visible(h), priorRenders = h.rendered.length;
      const waiting = deferred(); h.advance(1000);
      const next = reading(h, 1, { status: 'degraded', summary: 'Next summary.', active_public_conditions: 1 });
      h.response(next); h.response(delayed === 'health' ? () => waiting.promise : { observed_at: next.observed_at, staleness_seconds: 1, cohort: 'new' }, 'health');
      h.response(delayed === 'incidents' ? () => waiting.promise : { incidents: [{ id: 'INC-2', status: 'active' }], cohort: 'new' }, 'incidents');
      const requestCount = h.requests(delayed).length;
      const pending = h.api.cycle(); await settleUntil(() => h.requests(delayed).length > requestCount, `Expected delayed ${delayed} request`);
      h.render(); assert.equal(JSON.stringify(h.api.reads), previous); assert.equal(h.rendered.length, priorRenders);
      assert.equal(h.node('status-value').textContent, priorView.status); assert.equal(h.node('summary').textContent, priorView.summary);
      assert(h.node('obs-at').textContent.startsWith(`Observed ${initial.observed_at.slice(11, 19)}\u00a0UTC`));
      if (cancel) { h.pause(); assert.equal(JSON.stringify(h.api.reads), previous); assert.equal(h.node('live').dataset.state, 'paused'); }
      waiting.resolve(delayed === 'health' ? { observed_at: next.observed_at, staleness_seconds: 1, cohort: 'new' } : { incidents: [{ id: 'INC-2', status: 'active' }], cohort: 'new' });
      await pending;
      if (cancel) { assert.equal(JSON.stringify(h.api.reads), previous); assert.equal(h.node('summary').textContent, priorView.summary); assert.equal(h.rendered.length, priorRenders); }
      else {
        assert.equal(h.api.reads.organism.data.status, 'degraded'); assert.equal(h.api.reads.health.data.cohort, 'new'); assert.equal(h.api.reads.incidents.data.cohort, 'new');
        assert.equal(h.node('status-value').textContent, 'DEGRADED'); assert.equal(h.node('summary').textContent, 'Next summary.');
        assert(h.node('obs-at').textContent.startsWith(`Observed ${next.observed_at.slice(11, 19)}\u00a0UTC`)); assert.equal(h.rendered.length, priorRenders + 1);
        const rendered = JSON.parse(h.rendered.at(-1)); assert.equal(rendered.organism.status, 'degraded'); assert.equal(rendered.health.cohort, 'new'); assert.equal(rendered.incidents.cohort, 'new');
      }
    });
  }
}
await check('A staged read failure during a delayed cohort does not leak error or replace the old snapshot before commit', async () => {
  const h = harness(); h.response(reading(h)); h.response({ cohort: 'old' }, 'health'); await h.api.cycle();
  const previous = JSON.stringify(h.api.reads), waiting = deferred();
  h.response(null, 'organism', { status: 503 }); h.response(() => waiting.promise, 'health');
  const pending = h.api.cycle(); await settleUntil(() => h.requests('health').length === 2);
  h.render(); assert.equal(JSON.stringify(h.api.reads), previous); assert.equal(h.api.reads.organism.error, null);
  waiting.resolve({ cohort: 'new' }); await pending;
  assert.equal(h.api.reads.organism.data.status, 'stable'); assert.match(h.api.reads.organism.error, /HTTP 503/); assert.equal(h.api.reads.health.data.cohort, 'new'); notLive(h);
});
for (const organismFails of [false, true]) {
  await check(`A ${organismFails ? 'failed retained' : 'successful same-observation staged'} receipt cannot lose the age established during a delayed health read`, async () => {
    const h = harness(), initial = reading(h), waiting = deferred();
    h.response(initial); h.response({ cohort: 'old' }, 'health'); await h.api.cycle();
    const oldData = h.api.reads.organism.data;
    h.advance(1000); h.response(organismFails ? null : initial, 'organism', organismFails ? { status: 503 } : {});
    h.response(() => waiting.promise, 'health');
    const pending = h.api.cycle(); await settleUntil(() => h.requests('health').length === 2);
    // Let the organism response finish staging while health stays unresolved.
    for (let i = 0; i < 16; i++) await Promise.resolve();
    h.advance(1000, 3600000); h.render(); const established = h.age(); assert.equal(established, 3613000); notLive(h);
    h.advance(1000, -3598000); h.render(); assert.equal(h.age(), established); assert.equal(h.api.reads.organism.data, oldData);
    waiting.resolve({ cohort: 'new' }); await pending;
    assert.equal(h.api.reads.health.data.cohort, 'new'); assert.equal(h.age(), established); notLive(h);
    assert.equal(h.node('band-status').textContent, 'Was stable');
    assert.equal(h.api.reads.organism.data.staleness_seconds, 12); // Freshness never rewrites the API's published age.
    assert.equal(h.api.reads.organism.data === oldData, organismFails);
    h.advance(1000); h.render();
    assert(h.age() >= established && h.age() <= established + 1000); // No rejuvenation or double-counting at commit.
  });
}
await check('Pause then resume while a cohort is pending still rejects every pre-pause result', async () => {
  const h = harness(); h.response(reading(h)); h.response({ cohort: 'old' }, 'health'); await h.api.cycle();
  const before = JSON.stringify(h.api.reads), waiting = deferred();
  h.response(reading(h, 1, { status: 'unstable' })); h.response(() => waiting.promise, 'health');
  const pending = h.api.cycle(); await settleUntil(() => h.requests('health').length === 2);
  h.pause(); h.pause(); waiting.resolve({ cohort: 'discarded' }); await pending;
  assert.equal(h.api.state().paused, false); assert.equal(JSON.stringify(h.api.reads), before); assert.equal(h.node('summary').textContent, 'Fixture summary.');
});
await check('The six API fields remain unchanged when freshness demotes only snapshot presentation', async () => {
  const h = harness(); const data = await load(h); const original = JSON.stringify(data); h.pause(); h.advance(401000); h.render();
  assert.equal(JSON.stringify(h.api.reads.organism.data), original); assert.equal(h.node('status-value').textContent, 'STABLE');
  assert.equal(h.node('band-status').textContent, 'Was stable'); assert(h.basisCalls() > 0);
});

// R10-POOL-MERGE-ORDER: /health's body, the watch inside it and the kept pool inside the watch have three clocks. Whichever body brings the
// later watch, the later pool stays, with its own time; a chosen watch without a pool stays without one. Bodies go through the page's own
// fetch, refresh, cycle and commit. DNO's server gives watch and pool one time (the producer cases); the other orders are a precaution.
{
  const POOL = 'R10-POOL-MERGE-ORDER ', S = 1000, OLD = SERVER_NOW - 60 * S, iso = t => typeof t === 'number' ? new Date(t).toISOString() : t;
  const pool = (at, n, extra = {}) => ({ state: 'observed', kept: 8, answered_as_listed: n, no_answer: 8 - n, read_at: iso(at), ...extra });
  const body = (seen, round, kept, extra = {}) => ({ observed_at: iso(seen), staleness_seconds: (SERVER_NOW - seen) / S, on_chain_validators: { state: 'unavailable', observed_at: null },
    validator_watch: { state: kept ? 'no_agreed_list' : 'observed', round_at: iso(round), kept_pool: kept }, ...extra });
  const give = async (h, b, options) => { h.response(reading(h)); h.response(b, 'health', options); await h.api.cycle(); };
  const held = h => { const d = h.api.reads.health.data, w = d.validator_watch, p = w.kept_pool; return { seen: d.observed_at, watch: w.round_at, pool: p && p.read_at, answered: p && p.answered_as_listed, state: p && p.state }; };
  const after = async (first, second) => { const h = harness(); await give(h, first); h.advance(S); await give(h, second); return h; };
  const is = (h, seen, round, kept) => assert.deepEqual(held(h), { seen: iso(seen), watch: iso(round), pool: kept && kept.read_at, answered: kept && kept.answered_as_listed, state: kept && kept.state });
  const ORDER = { earlier: -4 * S, equal: 0, later: 4 * S };
  // Every order of the three clocks. A clock that is equal carries the same answers. ChatGPT's failing case A is "later body, earlier
  // watch, later pool"; its case D is "earlier body, later watch, earlier pool".
  for (const [top, dt] of Object.entries(ORDER)) for (const [watch, dw] of Object.entries(ORDER)) for (const [kept, dp] of Object.entries(ORDER))
    await check(POOL + `second body ${top}, its watch ${watch}, its pool ${kept}: the later of each stays`, async () => {
      const mine = pool(OLD - 2 * S, 0), its = dp ? pool(OLD - 2 * S + dp, 7) : mine, h = await after(body(OLD, OLD - S, mine), body(OLD + dt, OLD - S + dw, its));
      is(h, Math.max(OLD, OLD + dt), Math.max(OLD - S, OLD - S + dw), dp > 0 ? its : mine);
    });
  for (const [top, dt] of Object.entries(ORDER)) for (const [watch, dw] of Object.entries(ORDER))
    await check(POOL + `producer case, watch and pool with one time: second body ${top}, its watch ${watch}`, async () => {
      const mine = pool(OLD - S, 0), its = dw ? pool(OLD - S + dw, 7) : mine, h = await after(body(OLD, OLD - S, mine), body(OLD + dt, OLD - S + dw, its));
      is(h, Math.max(OLD, OLD + dt), Math.max(OLD - S, OLD - S + dw), dw > 0 ? its : mine);
    });
  for (const [top, dt] of Object.entries(ORDER)) {
    await check(POOL + `a later watch with a usable list and no pool, in a second body ${top}: no earlier pool comes back, not even one with a later time`, async () => {
      for (const at of [OLD - 2 * S, OLD + 9 * S]) is(await after(body(OLD, OLD - S, pool(at, 7)), body(OLD + dt, OLD + S, null)), Math.max(OLD, OLD + dt), OLD + S, null);
    });
    await check(POOL + `an earlier watch with a pool, in a second body ${top}: the usable list's watch stays, without a pool`, async () => {
      for (const at of [OLD - 6 * S, OLD + 9 * S]) is(await after(body(OLD, OLD - S, null), body(OLD + dt, OLD - 5 * S, pool(at, 7))), Math.max(OLD, OLD + dt), OLD - S, null);
    });
    await check(POOL + `a later watch without a usable list, in a second body ${top}: its pool is shown`, async () => {
      const its = pool(OLD + S, 7); is(await after(body(OLD, OLD - S, null), body(OLD + dt, OLD + S, its)), Math.max(OLD, OLD + dt), OLD + S, its);
    });
  }
  await check(POOL + 'a missing or invalid time is not a later one: the chosen watch keeps its own pool, and no other clock fills the gap', async () => {
    for (const bad of [undefined, null, '', 'soon']) {
      const good = pool(OLD - 2 * S, 3), none = { ...pool(0, 7), read_at: bad };
      let h = await after(body(OLD, OLD - S, good), body(OLD + S, OLD - 5 * S, none)); is(h, OLD + S, OLD - S, good);
      h = await after(body(OLD, OLD - 5 * S, good), body(OLD + S, OLD - S, none)); assert.equal(held(h).answered, 7); assert.equal(held(h).pool, bad); assert.equal(held(h).watch, iso(OLD - S));
    }
  });
  await check(POOL + 'stale, empty and read_fault go with their own time: a later one stays, an earlier one takes nothing back', async () => {
    for (const state of ['stale', 'empty', 'read_fault']) {
      const said = at => pool(at, 0, { state, answered_as_listed: null, no_answer: null }), good = pool(OLD - 2 * S, 7);
      let its = said(OLD - S); is(await after(body(OLD, OLD - S, good), body(OLD + S, OLD - 5 * S, its)), OLD + S, OLD - S, its);
      its = said(OLD - 6 * S); is(await after(body(OLD, OLD - 5 * S, good), body(OLD + S, OLD - S, its)), OLD + S, OLD - S, good);
    }
  });
  await check(POOL + 'what is kept keeps its age: in a body 400 s later it is said to be no longer current, with its own time', async () => {
    const mine = pool(SERVER_NOW - 420 * S, 7), h = await after(body(SERVER_NOW - 419 * S, SERVER_NOW - 425 * S, mine), body(SERVER_NOW - 10 * S, SERVER_NOW - 421 * S, pool(SERVER_NOW - 430 * S, 0)));
    is(h, SERVER_NOW - 10 * S, SERVER_NOW - 421 * S, mine); assert.match(keptLine(h.api.reads.health.data, h.api.observationAge(h.api.reads.health)), /11:53:00 UTC, is no longer current\.$/);
  });
  await check(POOL + 'no watch and no pool of either body is written into', async () => {
    for (const [dt, dw, dp] of [[4, -4, 4], [-4, 4, -4], [4, 4, -4], [-4, -4, 4], [0, 4, -4]]) {
      const h = harness(); await give(h, body(OLD, OLD - S, pool(OLD - 2 * S, 0))); h.response(body(OLD + dt * S, OLD - S + dw * S, pool(OLD - 2 * S + dp * S, 7)), 'health');
      const result = await h.api.refresh('health'), parts = [h.api.reads.health.data, result.read.data].flatMap(d => [d.validator_watch, d.validator_watch.kept_pool]), before = parts.map(x => JSON.stringify(x));
      assert.equal(h.api.commitReads({ health: result }, h.api.state().pauseRevision), true); assert.deepEqual(parts.map(x => JSON.stringify(x)), before);
      assert(!parts.includes(h.api.reads.health.data.validator_watch), 'the merged watch is an object of its own'); assert.equal(held(h).answered, dp > 0 ? 7 : 0);
    }
  });
  const first = () => body(OLD, OLD - S, pool(OLD - 2 * S, 3)), later = () => body(OLD + S, OLD, pool(OLD, 7));
  await check(POOL + 'a failed read commits no part and renews no receipt', async () => {
    const h = harness(); await give(h, first()); const { at, data } = h.api.reads.health, before = JSON.stringify(data); h.advance(20 * S);
    for (const options of [{ status: 503 }, { jsonError: true }]) { await give(h, later(), options); assert.equal(h.api.reads.health.data, data); assert.equal(JSON.stringify(data), before); assert.equal(h.api.reads.health.at, at); assert(h.api.reads.health.error); }
  });
  await check(POOL + 'Pause while a body is on its way: nothing of it is committed', async () => {
    const h = harness(); await give(h, first()); const before = JSON.stringify(h.api.reads), waiting = deferred(); h.response(reading(h)); h.response(() => waiting.promise, 'health');
    const pending = h.api.cycle(); await settleUntil(() => h.requests('health').length === 2); h.pause(); waiting.resolve(later()); await pending; assert.equal(JSON.stringify(h.api.reads), before);
  });
  await check(POOL + 'a body of another network is refused whole, whichever of the two endpoints sent it', async () => {
    for (const key of ['health', 'organism']) {
      const h = harness(); await give(h, first()); const before = JSON.stringify(h.api.reads.health.data), foreign = { context: 'another-network' };
      h.response(reading(h, 12, key === 'organism' ? foreign : {})); h.response({ ...later(), ...(key === 'health' ? foreign : {}) }, 'health'); await h.api.cycle();
      assert.equal(JSON.stringify(h.api.reads.health.data), before); assert(h.api.reads.health.error);
    }
  });
  await check(POOL + '/reading is built with the very same commit', async () => {
    const built = readingPage(HOME, readFileSync(join(ROOT, 'reading.html'), 'utf8')), commit = between('  function commitReads(staged, revision) {', '  const pick = (field) =>');
    assert.equal(built.split(commit).length, 2); assert.equal(HOME.split(commit).length, 2);
  });
}

assert(passed + failed > 0, 'No checks selected');
console.log(`\n${passed} passed, ${failed} failed (offline source-extraction unit checks; no browser/layout coverage).`);
process.exitCode = failed ? 1 : 0;
