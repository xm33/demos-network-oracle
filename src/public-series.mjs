// Public history for the homepage graphs: GET /series. Counts, heights and times only: never a validator's key, address or
// height, and nothing from the fleet. It is a record of what DNO read; no value here enters status.
//
// Two sources, two clocks:
//   reading     public_node_history, one row per completed public observation (written by recordPublicNodeHistory)
//   validators  public_validator_series, written here once per validator round, kept to one row per five minutes
// A round DNO did not make is a gap: buckets carry how many rounds they hold and how many were expected, and a value that was
// not read is null, never 0 and never the value before it.
//
// Every row belongs to one chain: the network label and, where it is known, the genesis hash. When either changes both series
// start again at that moment: two chains are never drawn as one line.
//
// The list and the watch are two reads with two times: observed_at is the list's, watch_at the watch's.
// The body's shape is series.schema.json, served at /series/schema.

export const SERIES_VERSION = "1.1";
export const SERIES_SLOT_MS = 300000;
export const SERIES_RETENTION_MS = 400 * 86400000;
const MIN = 60000, HOUR = 3600000, DAY = 86400000;
// reading: false where a window is too long to aggregate the per-round rows on request.
export const SERIES_WINDOWS = Object.freeze({
  "24h": Object.freeze({ spanMs: DAY, bucketMs: 30 * MIN, reading: true, seeds: true, cacheMs: 30000 }),
  "7d": Object.freeze({ spanMs: 7 * DAY, bucketMs: 2 * HOUR, reading: true, seeds: false, cacheMs: 300000 }),
  "30d": Object.freeze({ spanMs: 30 * DAY, bucketMs: 8 * HOUR, reading: true, seeds: false, cacheMs: 300000 }),
  "1y": Object.freeze({ spanMs: 364 * DAY, bucketMs: 4 * DAY, reading: false, seeds: false, cacheMs: 300000 })
});

// A misspelled label must stop the start: it would run the testnet reads under another name.
export const SERIES_NETWORKS = Object.freeze(["demos-testnet", "demos-mainnet"]);
export function seriesNetwork(value) {
  var v = String(value === undefined || value === null || value === "" ? "demos-testnet" : value);
  if (SERIES_NETWORKS.indexOf(v) === -1) throw new Error("DNO_NETWORK must be one of: " + SERIES_NETWORKS.join(", "));
  return v;
}
const iso = function(ms) { return new Date(ms).toISOString(); };
const count = function(v) { return Number.isSafeInteger(v) && v >= 0 ? v : null; };

// db: the shared observation database, or null. network: the label of the chain the configured seeds serve. chain: { chainId,
// genesisHash } where the network's profile pins them, or null.
export function createPublicSeries(db, network, nowMs, chain) {
  var scope = chain ? network + ":" + chain.genesisHash : network;
  var since = null, down = null, cache = new Map();
  if (!db) down = "no store is configured on this server";
  else {
    try {
      db.run("CREATE TABLE IF NOT EXISTS public_validator_series (network TEXT NOT NULL, slot INTEGER NOT NULL, observed_at INTEGER NOT NULL, active INTEGER, as_listed INTEGER, watch_at INTEGER, last_at INTEGER NOT NULL, rounds INTEGER NOT NULL, listed INTEGER NOT NULL, tries TEXT NOT NULL, PRIMARY KEY (network, slot))");
      // Sampled blocks: how many validators each names. That is one measure at every height; it is neither the ACTIVE list nor a count of who is online. The height is the key; the time is the block's own.
      db.run("CREATE TABLE IF NOT EXISTS public_block_series (network TEXT NOT NULL, height INTEGER NOT NULL, at INTEGER NOT NULL, named INTEGER NOT NULL, PRIMARY KEY (network, height))");
      db.run("CREATE INDEX IF NOT EXISTS idx_pbs_at ON public_block_series(network, at)");
      db.run("CREATE TABLE IF NOT EXISTS public_series_network (id INTEGER PRIMARY KEY CHECK (id = 1), network TEXT NOT NULL, since INTEGER NOT NULL)");
      var row = db.query("SELECT network, since FROM public_series_network WHERE id = 1").get();
      if (row && row.network === scope) since = row.since;
      else {
        // On the testnet the first start describes the rows already kept. Any later change, and any chain with a pinned
        // genesis, starts the record at this moment: rows of unknown origin are never given its name.
        since = row || chain ? nowMs : 0;
        db.prepare("INSERT INTO public_series_network (id, network, since) VALUES (1, ?, ?) ON CONFLICT(id) DO UPDATE SET network = excluded.network, since = excluded.since").run(scope, since);
      }
    } catch (e) { down = "the store is not available on this server"; }
  }

  // One validator round: { observedAt, active, watchAt, asListed }. active is null when no list was agreed. Within a slot the
  // latest agreed count is kept with its own time; a round without one never replaces it, but it is counted with its time (tries: "ms:1" with a list, "ms:0"
  // without), so a window that starts inside a slot counts only the rounds it holds. A round that is not newer than the last one recorded is refused.
  function recordValidators(r) {
    if (down || !r || !Number.isFinite(r.observedAt)) return false;
    var active = count(r.active), asListed = active === null || !Number.isFinite(r.watchAt) ? null : count(r.asListed);
    try {
      db.prepare("INSERT INTO public_validator_series (network, slot, observed_at, active, as_listed, watch_at, last_at, rounds, listed, tries) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?3, 1, ?7, ?3 || ':' || ?7) "
        + "ON CONFLICT(network, slot) DO UPDATE SET rounds = rounds + 1, listed = listed + excluded.listed, tries = tries || ',' || excluded.tries, last_at = excluded.last_at, "
        + "observed_at = CASE WHEN excluded.listed THEN excluded.observed_at ELSE observed_at END, active = CASE WHEN excluded.listed THEN excluded.active ELSE active END, "
        + "as_listed = CASE WHEN excluded.listed THEN excluded.as_listed ELSE as_listed END, watch_at = CASE WHEN excluded.listed THEN excluded.watch_at ELSE watch_at END "
        + "WHERE excluded.last_at > last_at")
        .run(scope, Math.floor(r.observedAt / SERIES_SLOT_MS), r.observedAt, active, asListed, asListed === null ? null : r.watchAt, active === null ? 0 : 1);
      db.prepare("DELETE FROM public_validator_series WHERE slot < ?").run(Math.floor((r.observedAt - SERIES_RETENTION_MS) / SERIES_SLOT_MS));
      return true;
    } catch (e) { return false; }
  }

  // One block two seeds returned alike: { height, at, keys }. Only the number of names is kept, never a name. A block may be
  // older than this record: its time is written in it, so the line can go back to the first block.
  function recordBlock(b) {
    if (down || !b || count(b.height) === null || !Number.isSafeInteger(b.at) || !Array.isArray(b.keys)) return false;
    try { db.prepare("INSERT OR IGNORE INTO public_block_series (network, height, at, named) VALUES (?, ?, ?, ?)").run(scope, b.height, b.at, b.keys.length); return true; }
    catch (e) { return false; }
  }
  function hasBlock(height) {
    try { return !down && !!db.query("SELECT 1 FROM public_block_series WHERE network = ? AND height = ?").get(scope, height); } catch (e) { return false; }
  }

  function readingBuckets(w, first, start, now, o) {
    var rows = db.query("SELECT CAST(ts / ? AS INTEGER) AS b, COUNT(*) AS n, SUM(status = 'stable') AS stable, SUM(status = 'degraded') AS degraded, SUM(status = 'unstable') AS unstable, SUM(status = 'unknown') AS unknown "
      + "FROM public_node_history WHERE ts >= ? AND ts <= ? GROUP BY b").all(w.bucketMs, start, now);
    // SQLite gives the other columns of the row that holds MAX(ts): the last seeds' median of each bucket.
    var heights = db.query("SELECT CAST(ts / ? AS INTEGER) AS b, MAX(ts) AS t, median_block AS h FROM public_node_history WHERE ts >= ? AND ts <= ? AND median_block IS NOT NULL GROUP BY b")
      .all(w.bucketMs, Math.max(start, o.heightsSince || 0), now);
    var byB = new Map(rows.map(function(r) { return [r.b, r]; })), hB = new Map(heights.map(function(r) { return [r.b, r]; }));
    var out = [];
    for (var b = first; b * w.bucketMs <= now; b++) {
      var r = byB.get(b), h = hB.get(b), from = Math.max(b * w.bucketMs, start), to = Math.min((b + 1) * w.bucketMs, now);
      out.push({ t: iso(Math.max(b * w.bucketMs, now - w.spanMs)), rounds: r ? r.n : 0, expected: Math.max(r ? r.n : 0, Math.floor((to - from) / o.intervalMs)),
        stable: r ? r.stable : 0, degraded: r ? r.degraded : 0, unstable: r ? r.unstable : 0, unknown: r ? r.unknown : 0,
        height: h ? h.h : null, height_at: h ? iso(h.t) : null });
    }
    return out;
  }

  // Per configured seed and bucket: rounds it answered, rounds it was asked, and the median response time of its answers.
  function seedBuckets(w, first, start, now, names) {
    var acc = names.map(function() { return new Map(); });
    db.query("SELECT ts, node_states FROM public_node_history WHERE ts >= ? AND ts <= ?").all(start, now).forEach(function(row) {
      var states; try { states = JSON.parse(row.node_states); } catch (e) { return; }
      if (!Array.isArray(states)) return;
      var b = Math.floor(row.ts / w.bucketMs);
      states.forEach(function(s) {
        var i = s ? names.indexOf(s.name) : -1;
        if (i < 0) return;
        var c = acc[i].get(b); if (!c) acc[i].set(b, c = { asked: 0, answered: 0, ms: [] });
        c.asked++;
        if (s.ok) { c.answered++; if (Number.isFinite(s.latency) && s.latency >= 0) c.ms.push(s.latency); }
      });
    });
    return names.map(function(name, i) {
      var buckets = [];
      for (var b = first; b * w.bucketMs <= now; b++) {
        var c = acc[i].get(b);
        if (!c) { buckets.push({ asked: 0, answered: 0, ms: null }); continue; }
        c.ms.sort(function(x, y) { return x - y; });
        buckets.push({ asked: c.asked, answered: c.answered, ms: c.ms.length ? c.ms[Math.floor(c.ms.length / 2)] : null });
      }
      return { name: name, buckets: buckets };
    });
  }

  function validatorPoints(w, first, start, now) {
    var rows = db.query("SELECT CAST(observed_at / ? AS INTEGER) AS b, MAX(observed_at) AS t, active, as_listed, watch_at FROM public_validator_series WHERE network = ? AND active IS NOT NULL AND observed_at >= ? AND observed_at <= ? GROUP BY b")
      .all(w.bucketMs, scope, start, now);
    // Sum only whole interior slots. Both boundary slots are clipped by attempt time; a shared boundary is counted once.
    var edge = Math.floor(start / SERIES_SLOT_MS), last = Math.floor(now / SERIES_SLOT_MS), perBucket = w.bucketMs / SERIES_SLOT_MS;
    var tries = new Map(db.query("SELECT CAST(slot / ? AS INTEGER) AS b, SUM(rounds) AS n, SUM(listed) AS ok FROM public_validator_series WHERE network = ? AND slot > ? AND slot < ? GROUP BY b")
      .all(perBucket, scope, edge, last).map(function(r) { return [r.b, { n: r.n, ok: r.ok }]; }));
    new Set([edge, last]).forEach(function(slot) {
      var cut = db.query("SELECT tries FROM public_validator_series WHERE network = ? AND slot = ?").get(scope, slot);
      if (!cut) return;
      var c = Math.floor(slot / perBucket), t = tries.get(c) || { n: 0, ok: 0 };
      cut.tries.split(",").forEach(function(x) { var p = x.split(":"); if (Number(p[0]) >= start && Number(p[0]) <= now) { t.n++; t.ok += Number(p[1]); } });
      tries.set(c, t);
    });
    // The last sampled block of each bucket.
    var blocks = db.query("SELECT CAST(at / ? AS INTEGER) AS b, MAX(at) AS t, height, named FROM public_block_series WHERE network = ? AND at >= ? AND at <= ? GROUP BY b")
      .all(w.bucketMs, scope, now - w.spanMs, now);
    var byB = new Map(rows.map(function(r) { return [r.b, r]; })), blockB = new Map(blocks.map(function(r) { return [r.b, r]; })), out = [];
    for (var b = first; b * w.bucketMs <= now; b++) {
      var r = byB.get(b), k = blockB.get(b);
      var n = tries.get(b), p = r ? { t: iso(r.t), active: r.active, answered_as_listed: r.as_listed, answered_at: r.watch_at === null ? null : iso(r.watch_at) } : { t: iso(Math.max(b * w.bucketMs, now - w.spanMs)), active: null, answered_as_listed: null, answered_at: null };
      p.rounds = n ? n.n : 0; p.rounds_with_list = n ? n.ok : 0;
      if (k) Object.assign(p, { named: k.named, block: k.height, block_at: iso(k.t) });
      out.push(p);
    }
    return out;
  }

  // o: { intervalMs, seedNames, heightsSince }. Throws on an unknown window; returns { error } when the store cannot be read.
  function read(name, now, o) {
    if (!Object.prototype.hasOwnProperty.call(SERIES_WINDOWS, name)) throw new RangeError("window must be 24h, 7d, 30d or 1y");
    var w = SERIES_WINDOWS[name], hit = cache.get(name);
    if (hit && now >= hit.at && now - hit.at < w.cacheMs) return hit.body;
    if (down) return { error: down };
    try {
      var start = Math.max(now - w.spanMs, since), first = Math.floor((now - w.spanMs) / w.bucketMs);   // the oldest bucket is partial, as the newest is
      var rec = db.query("SELECT MIN(observed_at) AS t FROM public_validator_series WHERE network = ? AND active IS NOT NULL AND observed_at >= ?").get(scope, since);
      var firstBlock = db.query("SELECT height, at FROM public_block_series WHERE network = ? ORDER BY height LIMIT 1").get(scope);
      var body = {
        series_version: SERIES_VERSION, network: network, chain: chain ? { chain_id: chain.chainId, genesis: chain.genesisHash } : null, window: name, bucket_seconds: w.bucketMs / 1000,
        from: iso(now - w.spanMs), to: iso(now),
        reading: w.reading ? { buckets: readingBuckets(w, first, start, now, o), seeds: w.seeds ? seedBuckets(w, first, start, now, o.seedNames) : null } : null,
        validators: { list_source: chain ? "gateway" : "two_seeds", since: rec && rec.t ? iso(rec.t) : null, first_block: firstBlock ? { height: firstBlock.height, at: iso(firstBlock.at) } : null, points: validatorPoints(w, first, start, now) },
        note: "What DNO recorded, not a complete history of the network. Each point is the last value read in its bucket, at the time it carries; rounds and rounds_with_list say how many validator rounds the part of the bucket inside the window holds, and how many of them gave a list. list_source says who gave the list: two_seeds (two public seeds alike) or gateway (one source, not checked for completeness). active: rows with status ACTIVE on the validator list DNO read; it does not say who is online. named: how many validators the list recorded in one block holds, as its committee wrote it; not a count of who is online. null or absent: not read."
      };
      cache.set(name, { at: now, body: body });
      return body;
    } catch (e) { return { error: "the record could not be read" }; }
  }
  return { recordValidators: recordValidators, recordBlock: recordBlock, hasBlock: hasBlock, read: read, available: function() { return !down; }, since: function() { return since; } };
}
