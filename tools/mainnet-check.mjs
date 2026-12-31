// mainnet-check.mjs — DNO's mainnet reads, once, with the agent's own code (src/open-reads.mjs). Look only: public questions to the
// three public seeds, the Demos team's gateway and the address each listed validator publishes. It starts nothing, opens
// no store and needs no wallet, no .env and no node_modules. It prints counts, seed names and reasons, never a key or a host.
//
// Run:  bun tools/mainnet-check.mjs            (--no-dial leaves the validators' own addresses out)
// It also says why validators were not asked, and tries one read DNO does not use yet: the validator set at old blocks.
// Exit: 0 "MAINNET READS OK"; 3 "MAINNET READS FAILED": do not switch DNO to mainnet.
import { MAINNET } from "../src/networks.mjs";
import { createOpenReads } from "../src/open-reads.mjs";
import { seedsSufficient, SEED_INFO_MAX_BYTES } from "../src/seed-read.mjs";
import { parseProbeOrigin, resolvePublicProbeOrigin } from "../src/public-safety.mjs";
import { nodeCallAt, reduceValidatorRows, STATUS_ACTIVE, runValidatorRound, createWatchHistory, publicOnChainValidators, publicValidatorWatch, keyOf } from "../src/validator-watch.mjs";

// What kind of address a row publishes, in words that name no host.
async function kindOf(r, resolveOrigin) {
  if (r.noUrl) return "without an address";
  const p = r.url ? parseProbeOrigin(r.url) : null;
  if (!p) return "with more than a host and a port";
  if (p.protocol === "https:") return "https";
  let o = null; try { o = await resolveOrigin(r.url); } catch { return "http, lookup failed"; }
  return o ? "public http" : "http, but private or not resolving";
}
export async function mainnetCheck(o = {}) {
  const say = o.say || console.log, R = createOpenReads(MAINNET), names = Object.keys(MAINNET.seeds), fetch = o.fetch ? { fetch: o.fetch } : {}, resolveOrigin = o.resolveOrigin || resolvePublicProbeOrigin;
  const reads = await Promise.all(names.map((n) => R.readSeed(MAINNET.seeds[n], Object.assign({ timeoutMs: 5000, maxBytes: SEED_INFO_MAX_BYTES }, fetch))));
  reads.forEach((r, i) => say(`${names[i]}  ${r.ok ? `answered in ${r.latencyMs} ms · ${r.identityMatch ? "its own key" : "ANOTHER KEY"} · block ${r.block} · ${r.peers} peers` : "no reading: " + r.error}`));
  const enough = seedsSufficient(reads), hs = reads.filter((r) => r.ok && r.block !== null).map((r) => r.block).sort((a, b) => a - b), now = Date.now();
  const seeds = names.map((n, i) => ({ name: n, url: MAINNET.seeds[n].url, exclude: reads[i].ok && reads[i].identityMatch ? null : "not read" }));
  const round = await runValidatorRound(Object.assign({ seeds, resolveOrigin, reference: () => hs.length >= 2 ? { height: hs[Math.floor(hs.length / 2)], observedAt: now } : null, dials: o.dials !== false,
    history: createWatchHistory(3600000, 60000), seedKeys: new Set(names.map((n) => keyOf(MAINNET.seeds[n].identity))), readList: R.readList, dial: R.dial }, fetch));
  const list = publicOnChainValidators(round, Date.now(), { seedsConfigured: 3 }), w = publicValidatorWatch(round, Date.now(), { seedsConfigured: 3, dials: o.dials !== false });
  say(`list     ${list.active === null ? "not shown" : list.active + " ACTIVE of " + list.listed} · ${list.reason}`);
  say(`block    ${list.latest_block ? `${list.latest_block.height} names ${list.latest_block.named} validators · made ${list.latest_block.at}` : "none read alike by two seeds"}`);
  if (w.state === "observed") say(`asked    ${w.watched - w.not_dialed} of ${w.watched} validators · ${w.answered_as_listed} answered as themselves · ${w.at_seed_height === null ? "heights not compared" : w.at_seed_height + " at the seeds' height"} · ${w.no_answer} no answer`);
  const why = w.not_dialed_reasons || {}, WORDS = { no_address: "published no address", not_public_http: "address is not a public http origin", name_unresolved: "name did not resolve to a public address", seeds_differ: "address disputed", over_cap: "over DNO's limit" };
  if (w.state === "observed" && w.not_dialed) {
    say(`         ${w.not_dialed} not asked: ${Object.entries(why).filter(([, n]) => n).map(([k, n]) => `${n} ${WORDS[k] || k}`).join(", ")}`);
    const g = await nodeCallAt(MAINNET.listUrl, "getValidators", {}, Object.assign({ timeoutMs: 10000, maxBytes: SEED_INFO_MAX_BYTES }, fetch)), kinds = {};
    for (const r of (g.ok && reduceValidatorRows(g.response)) || []) { const k = await kindOf(r, resolveOrigin); kinds[k] = (kinds[k] || 0) + 1; }
    say(`         addresses on the list: ${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(", ") || "not read"}`);
  }
  const old = await R.readBlock(90, seeds, Object.assign({ resolveOrigin, timeoutMs: 5000, maxBytes: SEED_INFO_MAX_BYTES }, fetch));
  say(`history  block 90 ${old.block ? `names ${old.block.keys.length} validators · made ${new Date(old.block.at).toISOString()}` : "was not returned alike by two seeds"}`);
  // A trial, outside the verdict: could the gateway give the ACTIVE list back to launch? Counts only.
  const set = [];
  for (const n of [1, 10000, 20000, 30000, list.latest_block ? list.latest_block.height : 38000]) {
    const g = await nodeCallAt(MAINNET.listUrl, "getValidatorSet", { blockNumber: n }, Object.assign({ timeoutMs: 10000, maxBytes: SEED_INFO_MAX_BYTES }, fetch)), v = g.ok && g.response && Array.isArray(g.response.validators) ? g.response.validators : null;
    set.push(`block ${n}: ${v ? `${v.filter((x) => String(x.status) === STATUS_ACTIVE && x.validAt !== null && Number(x.validAt) <= n).length} active of ${v.length}` : g.ok ? "unexpected shape" : g.error}`);
  }
  say(`trial    validator set at old blocks, from the gateway · ${set.join(" · ")}`);
  const ok = enough.sufficient && list.state === "gateway_reported" && !!old.block && round.faults.list === 0 && round.faults.dials === 0;
  say(ok ? "MAINNET READS OK" : "MAINNET READS FAILED" + (enough.reason ? ": " + enough.reason : ""));
  return ok ? 0 : 3;
}
if (import.meta.main) process.exit(await mainnetCheck({ dials: !process.argv.includes("--no-dial") }));
