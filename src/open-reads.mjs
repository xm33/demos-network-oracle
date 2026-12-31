// open-reads.mjs — DNO's reads on a network whose nodes refuse /info and getValidators to the public (Demos mainnet).
//
// Every call here is open to anyone on a mainnet node: GET /publickey, and the nodeCalls getChainIdentity, getPeerlist,
// getLastBlockNumber and getBlockByNumber. The validator list alone comes from the Demos team's public gateway.
//
//   seed       key, chain and peerlist of one configured seed, in the shape readSeedInfo returns (seed-read.mjs). A node that
//              does not name the configured genesis is not read: it gives no height.
//   dial       key and own height of one validator, in the shape the watch's /info dial returns (validator-watch.mjs).
//   block      one block as at least two seeds return it alike: number, hash, time and the validators it names.
//   list       the gateway's rows. One source, so it is never "agreed": it is a list the gateway reported (list.reported). It is
//              shown only while two seeds return the same recent block and every validator that block names is ACTIVE on
//              it. This does not show that the list is complete, or that every row belongs on it. So its rows are counted
//              and dialed, and nothing else: they enter no first-agreed record and no validator on it can stand in for a
//              seed (validator-watch.mjs).
//
// The validators a block names (content.peerlist) are the ACTIVE ones enough of its committee had seen at the parent block. That is the chain's statement,
// not DNO's, and not a count of who is online.
// Runtime tests: bun src/open-reads.test.mjs

import { cappedJson, isValidIdentity, isInternalError, keyOf, sanitizeHeight, probeErrorCategory } from "./public-safety.mjs";
import { normalizeBlockHash, SEED_INFO_TIMEOUT_MS, SEED_INFO_MAX_BYTES } from "./seed-read.mjs";
import { nodeCallAt, reduceValidatorRows, largestGroup, STATUS_ACTIVE } from "./validator-watch.mjs";

export const OTHER_CHAIN = "answers for another chain";
export const OTHER_KEY = "answers with another key";
export const NO_CHAIN = "its chain could not be confirmed";
export const BLOCKS_BACK = 3;        // the compared block lies this far under the seeds' lowest height, so all of them hold it
const HEIGHT_SPREAD = 25;            // a seed further behind than the agreement band does not pull the compared block back
const only200 = function(status) { return status === 200; };

async function readKey(origin, o) {
  try {
    var r = await cappedJson(origin + "/publickey", null, { timeoutMs: o.timeoutMs, maxBytes: 4096, fetch: o.fetch, read: only200 });
    if (r.status !== 200) return { ok: false, error: probeErrorCategory(null, r.status), status: r.status };
    if (typeof r.data !== "string") return { ok: false, error: "invalid response" };
    return { ok: true, value: r.data.trim(), ms: r.headersMs };
  } catch (e) { return { ok: false, error: probeErrorCategory(e) }; }
}

// profile: networks.mjs. seeds are { name, url } with resolveOrigin in the options; every read resolves, never throws.
export function createOpenReads(profile) {
  // Key and chain of one origin, asked together with whatever else is read there. "ok" only for the expected key on the
  // pinned chain. Every read below carries its own check: an earlier good answer never admits a later one.
  const chainOf = function(r) {
    if (!r.ok) return r.error === "internal error" ? r.error : NO_CHAIN;
    var c = r.response && typeof r.response === "object" ? r.response : {};
    return normalizeBlockHash(c.genesisHash) === profile.genesisHash && c.chainId === profile.chainId ? null : OTHER_CHAIN;
  };
  async function admitted(s, o, read) {
    var want = profile.seeds[s.name], key = want && want.url === s.url ? keyOf(want.identity) : null;
    if (!s.origin) return { ok: false, error: s.error };
    if (key === null) return { ok: false, error: "not a configured seed" };
    var got = await Promise.all([readKey(s.origin, o), nodeCallAt(s.origin + "/", "getChainIdentity", {}, o), read(s.origin)]);
    if (!got[0].ok) return { ok: false, error: got[0].error };
    if (keyOf(got[0].value) !== key) return { ok: false, error: OTHER_KEY };
    var wrong = chainOf(got[1]);
    return wrong ? { ok: false, error: wrong } : got[2];
  }

  async function readSeed(node, opts) {
    var o = { timeoutMs: (opts && opts.timeoutMs) || SEED_INFO_TIMEOUT_MS, maxBytes: (opts && opts.maxBytes) || SEED_INFO_MAX_BYTES, fetch: opts && opts.fetch };
    var got = await Promise.all([readKey(node.url, o), nodeCallAt(node.url + "/", "getChainIdentity", {}, o), nodeCallAt(node.url + "/", "getPeerlist", {}, o)]);
    var key = got[0], chain = got[1], peers = got[2];
    if (!key.ok) return key.status ? { ok: false, error: key.error, status: key.status } : { ok: false, error: key.error };
    var wrong = chainOf(chain);
    if (wrong) return { ok: false, error: wrong, wrongChain: wrong === OTHER_CHAIN };
    if (!peers.ok) return { ok: false, error: peers.error };
    if (!Array.isArray(peers.response)) return { ok: false, error: "invalid response" };
    var nodeKey = keyOf(node.identity), answeredKey = keyOf(key.value), match = answeredKey === null ? null : answeredKey === nodeKey;
    var id = answeredKey === null ? null : "0x" + answeredKey, own = match ? peers.response.find(function(p) { return p && keyOf(p.identity) === nodeKey; }) : null;
    var block = own && own.sync ? sanitizeHeight(own.sync.block) : null;
    return { ok: true, latencyMs: key.ms, block: block, height_source: block === null ? null : "self", version: "?", peers: peers.response.length, identityMatch: match,
      peerlist: peers.response, answeredId: id !== null && isValidIdentity(id) ? id : null, block_hash: block === null ? null : normalizeBlockHash(own.sync.block_hash) };
  }

  async function dial(origin, o) {
    var got = await Promise.all([readKey(origin, o), nodeCallAt(origin + "/", "getLastBlockNumber", {}, o), nodeCallAt(origin + "/", "getChainIdentity", {}, o)]);
    if (!got[0].ok) return { answered: false, error: got[0].error, height: null };
    // On another chain it is no answer for this one; with its chain not confirmed it has no height here.
    var wrong = chainOf(got[2]);
    if (wrong === OTHER_CHAIN || wrong === "internal error") return { answered: false, error: wrong, height: null };
    return { answered: true, key: keyOf(got[0].value), height: !wrong && got[1].ok ? sanitizeHeight(got[1].response) : null, version: null };
  }

  async function originsOf(seeds, o) {
    return Promise.all(seeds.map(async function(s) {
      if (s.exclude) return { name: s.name, url: s.url, origin: null, error: s.exclude };
      var timer, unresolved = { name: s.name, url: s.url, origin: null, error: "address not resolved to a public http origin" };
      var ms = Number.isFinite(o.lookupTimeoutMs) && o.lookupTimeoutMs > 0 ? o.lookupTimeoutMs : Number.isFinite(o.timeoutMs) && o.timeoutMs > 0 ? o.timeoutMs : SEED_INFO_TIMEOUT_MS;
      try {
        return await Promise.race([
          Promise.resolve().then(function() { return o.resolveOrigin(s.url); }).then(function(a) {
            return { name: s.name, url: s.url, origin: a || null, error: a ? null : unresolved.error };
          }, function(e) { return { name: s.name, url: s.url, origin: null, error: isInternalError(e) ? "internal error" : unresolved.error }; }),
          new Promise(function(resolve) { timer = setTimeout(function() { resolve(unresolved); }, ms); })
        ]);
      } finally { clearTimeout(timer); }
    }));
  }
  // One block from one seed, reduced to what is compared. null: not a block of this number in the expected shape.
  function reduceBlock(b, height) {
    var c = b && typeof b === "object" ? b.content : null, hash = b ? normalizeBlockHash(b.hash) : null, t = c ? Number(c.timestamp) : NaN;
    if (!c || hash === null || sanitizeHeight(b.number) !== height || !Number.isSafeInteger(t) || t < 1e9 || t > 1e11 || !Array.isArray(c.peerlist)) return null;
    var keys = c.peerlist.map(function(p) { return keyOf(p); });
    if (keys.some(function(k) { return k === null; }) || new Set(keys).size !== keys.length) return null;
    return { height: height, hash: hash, at: t * 1000, keys: keys.sort() };
  }
  // { block, answered, agreed, errors }: block is null unless at least two seeds return the same one.
  async function readBlockAt(height, at, o) {
    var reads = await Promise.all(at.map(async function(s) {
      var r = await admitted(s, o, function(origin) { return nodeCallAt(origin + "/", "getBlockByNumber", { blockNumber: height }, o); }), b = r.ok ? reduceBlock(r.response, height) : null;
      return { name: s.name, block: b, error: b ? null : r.ok ? "unexpected shape" : r.error };
    }));
    var have = reads.filter(function(r) { return r.block; });
    var best = largestGroup(have.map(function(r) { return { sig: JSON.stringify(r.block), block: r.block }; }));
    return { block: best ? best[0].block : null, answered: have.length, agreed: best ? best.length : 0, errors: reads };
  }
  async function readBlock(height, seeds, o) { return readBlockAt(height, await originsOf(seeds, o), o); }

  async function readHeights(at, o) {
    return Promise.all(at.map(async function(s) {
      var r = await admitted(s, o, function(origin) { return nodeCallAt(origin + "/", "getLastBlockNumber", {}, o); });
      var height = r.ok ? sanitizeHeight(r.response) : null;
      return { name: s.name, height: height, error: height !== null ? null : r.ok ? "unexpected shape" : r.error };
    }));
  }

  // Each seed's own height by the public reading's rule (readSeed: its configured key, the pinned chain, its own peerlist entry),
  // read here, in the round: what decides who may stand in for a seed never rests on an earlier observation (validator-watch.mjs).
  async function readOwn(at, o) {
    return Promise.all(at.map(async function(s) {
      var want = profile.seeds[s.name];
      if (!s.origin) return { name: s.name, height: null, error: s.error };
      if (!want || want.url !== s.url) return { name: s.name, height: null, error: "not a configured seed" };
      var r = await readSeed({ url: s.origin, identity: want.identity }, o), height = r.ok && r.height_source === "self" ? sanitizeHeight(r.block) : null;
      return { name: s.name, height: height, error: height !== null ? null : !r.ok ? r.error : r.identityMatch === true ? "no height of its own" : OTHER_KEY };
    }));
  }

  // The validator round's list read: { list, reads, block, own }, list in agreeLists' shape (validator-watch.mjs).
  async function readList(o) {
    var at = await originsOf(o.seeds, o);
    var got = await Promise.all([nodeCallAt(profile.listUrl, "getValidators", {}, o), readHeights(at, o), readOwn(at, o)]);
    var rows = got[0].ok ? reduceValidatorRows(got[0].response) : null, listError = rows ? null : got[0].ok ? "unexpected shape" : got[0].error;
    var heads = got[1], hs = heads.map(function(r) { return r.height; }).filter(function(h) { return h !== null; });
    var top = hs.length ? Math.max.apply(null, hs) : null, near = hs.filter(function(h) { return top - h <= HEIGHT_SPREAD; });
    var height = near.length ? Math.min.apply(null, near) - BLOCKS_BACK : null;
    var b = height !== null && height > 0 ? await readBlockAt(height, at, o) : { block: null, answered: 0, agreed: 0, errors: at };
    var reads = b.errors.map(function(e) {
      var h = heads.find(function(r) { return r.name === e.name; }), error = h && h.error;
      return { name: e.name, listError: e.error === "internal error" || error === "internal error" ? "internal error" : e.error || error || null };
    }).concat([{ name: "gateway", listError: listError }]);
    var base = { seedsAnswered: b.answered, stake: null, seedsAgreed: null, blockSeeds: b.agreed, agreed: false, reported: false, rows: null };
    var out = function(x) { return { list: Object.assign(base, x), reads: reads, block: b.block, own: got[2] }; };
    if (reads.some(function(r) { return r.listError === "internal error"; })) return out({ reason: "DNO's own read of the validator list ended in an internal error" });
    if (!rows) return out({ reason: "the Demos team's public gateway returned no validator list" });
    if (!b.block) return out({ reason: "fewer than two public seeds returned the same recent block, so the gateway's list could not be checked" });
    var active = new Set(rows.filter(function(r) { return r.status === STATUS_ACTIVE; }).map(function(r) { return r.key; }));
    var missing = b.block.keys.filter(function(k) { return !active.has(k); }).length;
    if (missing > 0) return out({ reason: "a recent block names " + missing + (missing === 1 ? " validator that is" : " validators that are") + " not ACTIVE on the gateway's list" });
    return out({ reported: true, rows: rows.map(function(r) { return { key: r.key, status: r.status, url: r.url, noUrl: r.noUrl, urlsDiffer: false }; }),
      reason: "the Demos team's public gateway returned the list, and every validator named in a recent block, as " + b.agreed + " of " + o.seeds.length + " public seeds returned it, is on it" });
  }
  return { readSeed: readSeed, dial: dial, readList: readList, readBlock: readBlock };
}

// ---- growth back to launch --------------------------------------------------------------------------------------------
export const SAMPLE_EVERY = 90;      // blocks: about 15 minutes at 10 s a block
// Reads the sample blocks that are not in the store yet, oldest first, one at a time with a pause between them. A block two
// seeds do not return alike is left out and tried again on the next run. o: { store: { has(height), add(block) },
// readBlock(height) -> { block }, head, pauseMs, max, stopped() }. Returns { read, missed }.
export async function backfillBlocks(o) {
  var read = 0, missed = 0, max = o.max || 1500, pause = Number.isFinite(o.pauseMs) ? o.pauseMs : 1000;
  for (var h = 1; h <= o.head && read + missed < max; h = h === 1 ? SAMPLE_EVERY : h + SAMPLE_EVERY) {   // block 1 gives the age of the chain
    if (o.stopped && o.stopped()) break;
    if (o.store.has(h)) continue;
    var r = await o.readBlock(h);
    if (r && r.block && o.store.add(r.block)) read++; else missed++;
    if (missed >= 20 && read === 0) break;   // nothing answers: leave it for the next run
    await new Promise(function(res) { setTimeout(res, pause); });
  }
  return { read: read, missed: missed };
}
