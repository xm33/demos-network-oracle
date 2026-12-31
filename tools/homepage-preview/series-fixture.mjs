// Synthetic GET /series bodies for the offline preview and the browser checks. Made-up numbers in the shape
// src/public-series.mjs publishes; never a capture of any network. No clock and no randomness: the same input, the same body.
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
const W = { "24h": [DAY, 30 * MIN], "7d": [7 * DAY, 2 * HOUR], "30d": [30 * DAY, 8 * HOUR], "1y": [364 * DAY, 4 * DAY] };
const iso = (ms) => new Date(ms).toISOString();
const wob = (n) => { const x = Math.sin(n * 12.9898) * 43758.5453; return x - Math.floor(x); };
// kind "steady": a set that barely moves. kind "growing": a record three days old that rises, falls once and has a gap.
export function seriesFixture(name, nowMs, { kind = "steady", active = 35, asListed = 6, height = 14611, network = "demos-testnet", seeds = ["kyne-node2", "kyne-node3", "kyne-node3b"], silent = [], stoppedMs = 0, named = null, context = network === "demos-mainnet" ? "demos-mainnet:8587492:596c9acd862a88b9" : network } = {}) {
  const [span, bucket] = W[name], first = Math.floor((nowMs - span) / bucket), since = kind === "growing" ? nowMs - 3 * DAY : nowMs - 26 * DAY;
  const gap = (t) => t > nowMs - 9.6 * HOUR && t < nowMs - 7.1 * HOUR || bucket === 2 * HOUR && t > nowMs - 62 * HOUR && t < nowMs - 50 * HOUR, points = [], buckets = [];
  const countAt = (t) => { const f = (t - since) / (nowMs - since); return kind === "growing" ? Math.max(4, Math.round(4 + (active - 4) * (f ** .8) - (f > .55 && f < .68 ? active * .09 : 0))) : active - (t < nowMs - 4 * DAY ? 1 : 0) - (t < nowMs - 11 * DAY ? 2 : 0); };
  // named.halt: [from, to] in ms, a time in which the chain made no block. ran: how long it made blocks since t.
  const halt = named && named.halt, ran = (t) => nowMs - t - (halt ? Math.max(0, Math.min(nowMs, halt[1]) - Math.max(t, halt[0])) : 0);
  for (let b = first; b * bucket <= nowMs; b++) {
    const t = b * bucket, at = Math.min(t + bucket - MIN, nowMs - 30000), off = at < since || (bucket <= 2 * HOUR && gap(at));
    points.push(off ? { t: iso(t), active: null, answered_as_listed: null } : { t: iso(at), active: at > nowMs - 5 * MIN ? active : countAt(at), answered_as_listed: Math.max(0, Math.round(asListed * countAt(at) / active)) });
    const expected = Math.max(0, Math.floor((Math.min(t + bucket, nowMs) - Math.max(t, since)) / 20000)), rounds = off ? 0 : expected;
    const unknown = off ? 0 : (b * 7) % 23 === 0 ? Math.round(rounds * .45) : 0, degraded = off ? 0 : stoppedMs && nowMs - at < stoppedMs - 30 * MIN ? rounds - unknown : (b * 5) % 31 === 0 ? Math.round(rounds * .6) : 0;
    buckets.push({ t: iso(t), rounds, expected, stable: rounds - unknown - degraded, degraded, unstable: 0, unknown, height: off || (named && at < named.steps[0][0]) ? null : Math.max(1, Math.round(height - Math.max(0, ran(at) - stoppedMs) / 9000)), height_at: off || (named && at < named.steps[0][0]) ? null : iso(at) });
  }
  const perSeed = seeds.map((n, i) => ({ name: n, buckets: buckets.map((b, k) => { const asked = b.rounds, answered = !asked || silent.includes(n) ? 0 : wob(k + i * 71) > .93 ? Math.round(asked * .6) : asked; return { asked, answered, ms: answered ? Math.round(60 + i * 40 + wob(k * 3 + i) * 30) : null }; }) }));
  // named: [[ms, count], …] in time order: what sampled blocks name, from the first block on; the list only from listedFrom.
  if (named) {
    const steps = named.steps, seen = (t) => { let v = null; for (const [at, n] of steps) if (at <= t) v = n; return v; };
    points.forEach((p, i) => {
      const from = (first + i) * bucket, at = Math.min(from + bucket - MIN, nowMs - 30000), v = seen(at), moving = !stoppedMs || from < nowMs - stoppedMs;
      if (at < named.listedFrom) { p.t = iso(from); p.active = null; p.answered_as_listed = null; } else { p.t = iso(at); p.active = named.listed ? named.listed.reduce((a, [t, n]) => t <= at ? n : a, null) : active; p.answered_as_listed = Math.min(asListed, p.active); }
      if (v !== null && moving && !(halt && at >= halt[0] && at < halt[1])) Object.assign(p, { named: v, block: Math.max(1, Math.round(height - ran(at - 20000) / 10000)), block_at: iso(at - 20000) });
    });
  }
  points.forEach((p) => { const n = p.active === null ? 0 : Math.round(bucket / MIN); p.rounds = n; p.rounds_with_list = n; p.answered_at = p.active === null ? null : p.t; });
  return { context, series_version: "1.1", network, chain: network === "demos-mainnet" ? { chain_id: 8587492, genesis: "596c9acd862a88b9655358ceb3f08ee475a71c7456cbc539e2c6d723c4d3a727" } : null, window: name, bucket_seconds: bucket / 1000, from: iso(first * bucket), to: iso(nowMs),
    reading: name === "1y" ? null : { buckets, seeds: name === "24h" ? perSeed : null }, validators: { list_source: network === "demos-mainnet" ? "gateway" : "two_seeds", since: iso(named ? named.listedFrom : since), first_block: named ? { height: 1, at: iso(named.steps[0][0]) } : null, points }, note: "SYNTHETIC: made-up numbers for the offline preview.", _synthetic: true };
}
