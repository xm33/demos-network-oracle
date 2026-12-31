// DNO's mainnet reads against a network that refuses what mainnet refuses.
import { Database } from "bun:sqlite";
import { MAINNET } from "./networks.mjs";
import { createOpenReads, backfillBlocks, OTHER_CHAIN, OTHER_KEY, NO_CHAIN, BLOCKS_BACK, SAMPLE_EVERY } from "./open-reads.mjs";
import { gatedWorld, hashAt, GENESIS_AT } from "./gated-world.fixture.mjs";
import { readSeedInfo, seedsSufficient } from "./seed-read.mjs";
import { listedStatus, runValidatorRound, createWatchHistory, publicOnChainValidators, publicValidatorWatch, validatorsSentence, roundLogLine } from "./validator-watch.mjs";
import { readWitnesses, nextCandidates, POOL_BASIS } from "./witnesses.mjs";
import { mainnetCheck } from "../tools/mainnet-check.mjs";
import { createPublicSeries } from "./public-series.mjs";
let pass = 0, fail = 0;
const J = JSON.stringify;
const check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + J(got).slice(0, 700))); } };
const R = createOpenReads(MAINNET), names = Object.keys(MAINNET.seeds), seeds = names.map((n) => ({ name: n, url: MAINNET.seeds[n].url })), host = (i) => new URL(seeds[i].url).host;
const node = (i) => MAINNET.seeds[names[i]], NOW = (GENESIS_AT + 38034 * 10 + 5) * 1000;
const round = (w, more) => runValidatorRound(Object.assign({ seeds, resolveOrigin: w.resolveOrigin, fetch: w.fetch, now: () => NOW, history: createWatchHistory(3600000, 60000), reference: () => ({ height: w.height, observedAt: NOW }),
  seedKeys: new Set(names.map((n) => MAINNET.seeds[n].identity.slice(2))), readList: R.readList, dial: R.dial }, more));
const oc = (r) => publicOnChainValidators(r, NOW, { seedsConfigured: 3 });

{
  const w = gatedWorld();
  const old = await Promise.all([0, 1, 2].map((i) => readSeedInfo(node(i), { fetch: w.fetch })));
  check("the testnet read finds nothing on mainnet: three refusals, no reading", old.every((r) => !r.ok && r.status === 403) && !seedsSufficient(old).sufficient, old);
  const now = await Promise.all([0, 1, 2].map((i) => R.readSeed(node(i), { fetch: w.fetch })));
  check("the open read gives each seed's key, own height, block hash and peers", now.every((r) => r.ok && r.identityMatch === true && r.height_source === "self" && r.block === 38034 && r.block_hash === hashAt(38034) && r.peers === 20 && r.version === "?") && seedsSufficient(now).sufficient, now.map((r) => ({ ...r, peerlist: 0 })));
}
{
  const w = gatedWorld(); w.chain[host(0)] = "f".repeat(64); w.nodes.get(host(1)).names = "0x" + "9".repeat(64);
  const a = await R.readSeed(node(0), { fetch: w.fetch }), b = await R.readSeed(node(1), { fetch: w.fetch });
  check("a seed on another chain is not read", !a.ok && a.error === OTHER_CHAIN, a);
  check("a seed that gives another key gives no height", b.ok && b.identityMatch === false && b.block === null && b.block_hash === null, b.block);
  const noChain = async (u, i) => /getChainIdentity/.test((i && i.body) || "") ? Response.json({ result: 503, response: "state_not_ready" }, { status: 503 }) : w.fetch(u, i);
  const c = await R.readSeed(node(2), { fetch: noChain }); check("a seed that cannot say its chain gives no reading", !c.ok && c.error === NO_CHAIN, c);
  w.fault = true; const d = await R.readSeed(node(2), { fetch: w.fetch }); check("a fault of DNO's own is called that", !d.ok && d.error === "internal error", d);
}
{
  const w = gatedWorld(), r = await round(w), o = oc(r), v = publicValidatorWatch(r, NOW, { seedsConfigured: 3 });
  check("one round: 20 on the list, 19 named in the block below the head; one source is reported, never agreed", o.state === "gateway_reported" && o.seeds_agreed === null && o.active === 20 && o.listed_by === "gateway" && o.latest_block.named === 19 && o.latest_block.height === 38034 - BLOCKS_BACK && o.latest_block.seeds_agreed === 3, o);
  check("every listed validator is asked for its key and height, and answers", v.state === "observed" && v.watched === 20 && v.answered_as_listed === 20 && v.at_seed_height === 20, v);
  check("no refused call is sent to any node", !w.asked.some((x) => x.host !== "omnipoint.demos.network" && ["/info", "getValidators", "getNetworkParameters"].includes(x.what)));
  check("the published objects name no key, address or host", !/0x[0-9a-f]{8}|test:|demos\.sh|aaaaaaaa/.test(J([o, v])), [o, v]);
  check("the sentence without JavaScript and the log line name the source", /gateway listed them/.test(validatorsSentence(o, v, 8)) && /names 19 validators\./.test(validatorsSentence(o, v, 8)) && /reported by the gateway, fits block 38031 \(19 named\)/.test(roundLogLine(r)), [validatorsSentence(o, v, 8), roundLogLine(r)]);
}
{
  const w = gatedWorld(); w.rows = w.list().slice(0, 18); const r = await round(w), o = oc(r);
  check("a list that lacks a validator the block names is not shown; the block's own count still is", o.state === "not_agreed" && o.active === null && /names 1 validator that is not ACTIVE/.test(o.reason) && o.latest_block.named === 19, o);
}
{
  const w = gatedWorld(); w.gateway = false; const o = oc(await round(w));
  check("without the gateway there is no list, never a zero", o.state === "not_agreed" && o.active === null && o.latest_block.named === 19 && /gateway returned no validator list/.test(o.reason), o);
}
{
  const w = gatedWorld(); w.hash[host(0)] = "b".repeat(64); w.down.add(host(1)); const o = oc(await round(w));
  check("two seeds that return different blocks: nothing is shown", o.state === "not_agreed" && o.active === null && o.latest_block === null, o);
  w.down.clear(); const p = oc(await round(w)); check("two of three seeds alike are enough, and the count of seeds says two", p.state === "gateway_reported" && p.latest_block.seeds_agreed === 2, p);
}
{
  const w = gatedWorld(); w.headOf[host(2)] = 20000; const o = oc(await round(w));
  check("a seed far behind does not pull the compared block back", o.state === "gateway_reported" && o.latest_block.height === 38034 - BLOCKS_BACK, o);
  w.onlineAt = (h, ids) => [ids[0], ids[0]]; const q = oc(await round(w)); check("a block that names one validator twice is not used", q.latest_block === null && q.state === "not_agreed", q);
  w.fault = true; const f = await round(w); check("a fault of DNO's own is reported as its own", /internal error/.test(f.list.reason) && f.faults.list > 0, f.list);
}
{
  const w = gatedWorld(), k = w.key(5), c = [{ key: k, url: "http://v5.test:54550", at: NOW }];
  const a = await readWitnesses(c, { resolveOrigin: w.resolveOrigin, fetch: w.fetch, readSeed: R.readSeed });
  check("a validator can stand in for a seed through the open read", a[0].asListed && a[0].height === 38034, a);
}
{
  const w = gatedWorld({ height: 38034 }), db = new Database(":memory:");
  db.run("CREATE TABLE public_node_history (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL, median_block INTEGER, node_states TEXT NOT NULL)");
  const s = createPublicSeries(db, MAINNET.label, NOW), store = { has: s.hasBlock, add: s.recordBlock }, opt = { resolveOrigin: w.resolveOrigin, fetch: w.fetch };
  const run = (head) => backfillBlocks({ store, head, pauseMs: 0, readBlock: (h) => R.readBlock(h, seeds, opt) });
  const first = await run(38031), n = w.asked.length, again = await run(38031);
  check("the blocks since launch are read once: block 1 and one in " + SAMPLE_EVERY, first.read === 1 + Math.floor(38031 / SAMPLE_EVERY) && first.missed === 0 && again.read === 0 && w.asked.length === n, [first, again]);
  const o = { intervalMs: 20000, seedNames: names, heightsSince: 0 }, y = s.read("7d", NOW, o), pts = y.validators.points.filter((p) => p.named !== undefined);
  check("the line goes back to the first day, from 8 to 19, on the blocks' own times", y.validators.first_block.height === 1 && pts[0].named === 8 && pts.at(-1).named === 19 && pts.every((p) => Date.parse(p.block_at) <= NOW), [pts[0], pts.at(-1)]);
  check("time before the first block is a gap", y.validators.points[0].named === undefined && y.validators.points[0].active === null, y.validators.points[0]);
  check("the record keeps counts, never a validator's key", !/0x|demos\.sh/.test(J(y)) && J(db.query("SELECT * FROM public_block_series LIMIT 1").get()).length < 90);
  const db2 = new Database(":memory:"); db2.run("CREATE TABLE public_node_history (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL, median_block INTEGER, node_states TEXT NOT NULL)");
  const s2 = createPublicSeries(db2, MAINNET.label, NOW); w.down = new Set([host(0), host(1)]);
  const none = await backfillBlocks({ store: { has: s2.hasBlock, add: s2.recordBlock }, head: 38031, pauseMs: 0, readBlock: (h) => R.readBlock(h, seeds, opt) });
  check("with one seed left no old block is taken, and the run stops early", none.read === 0 && none.missed === 20, none);
}
{
  const w = gatedWorld(), out = [], go = () => mainnetCheck({ fetch: w.fetch, resolveOrigin: w.resolveOrigin, say: (l) => out.push(l) });
  const ok = await go(), text = out.join("\n"); w.gateway = false; const bad = await go();
  check("the check before the switch passes here, prints no key or host, and fails without the list", ok === 0 && /20 ACTIVE of 20/.test(text) && /MAINNET READS OK/.test(text) && !/0x|demos\.sh|\.test/.test(text) && bad === 3, [ok, bad, text]);
}
{
  const w = gatedWorld(), out = [], rows = w.list(); w.rows = rows.map((r, i) => i === 5 ? { ...r, connectionUrl: "https://v5.test:54550" } : i === 6 ? { ...r, connectionUrl: "" } : i === 7 ? { ...r, connectionUrl: "http://v7.test:54550/rpc" } : i === 8 ? { ...r, connectionUrl: "http://127.0.0.1:54550" } : r); w.setHistory = true;
  const code = await mainnetCheck({ fetch: w.fetch, resolveOrigin: async (u) => /127\.0/.test(u) ? null : w.resolveOrigin(u), say: (l) => out.push(l) }), text = out.join("\n");
  check("the check says why validators were not asked, in counts, and tries the set at old blocks outside its verdict", code === 0 && /4 not asked: 1 published no address, 3 address is not a public http origin|4 not asked: 1 published no address, 2 address is not a public http origin, 1 name/.test(text) && /16 public http/.test(text) && /1 https/.test(text) && /1 with more than a host and a port/.test(text) && /1 http, but private/.test(text) && /block 1: 7 active of 7 .+ block 30000: 8 active of 8/.test(text) && !/0x|\.test|127/.test(text), text);
}
// ---- source binding and the reported list: the cases of ChatGPT's review of r2 (OR1 to OR3) --------------------------
{
  const opt = (w) => ({ seeds, resolveOrigin: w.resolveOrigin, fetch: w.fetch, timeoutMs: 200, maxBytes: 2 * 1024 * 1024 });
  const w = gatedWorld(); seeds.forEach((s, i) => { w.chain[host(i)] = "f".repeat(64); });
  const l = await R.readList(opt(w)), b = await R.readBlock(90, seeds, opt(w));
  check("OR1-LIST-WRONG-CHAIN three seeds of another chain give no block and no list", !l.block && !l.list.reported && !l.list.agreed && l.reads.filter((r) => r.listError === OTHER_CHAIN).length === 3 || l.block === null && !l.list.reported, l);
  check("OR1-BACKFILL a block from another chain is not taken, and the reason is kept", b.block === null && b.errors.every((e) => e.error === OTHER_CHAIN), b);
  const k = gatedWorld(); seeds.forEach((s, i) => { k.nodes.get(host(i)).names = "0x" + "8".repeat(64); });
  check("OR1-BLOCK-WRONG-KEY an origin that now gives another key gives no block, whatever it gave before", (await R.readBlock(90, seeds, opt(k))).errors.every((e) => e.error === OTHER_KEY) && !(await R.readList(opt(k))).list.reported);
  const g = gatedWorld(), other = [{ name: "someone", url: seeds[0].url }, { name: names[1], url: "http://elsewhere.test:54550" }];
  check("OR1-MISSING-ADMISSION a source that is not a configured seed gives no block and is not asked", (await R.readBlock(90, other, opt(g))).block === null && g.asked.length === 0, g.asked);
  const s = gatedWorld(); s.chainId = String(MAINNET.chainId); check("the chain id is compared as it is, not coerced", !(await R.readSeed(node(0), { fetch: s.fetch })).ok);
}
{
  const w = gatedWorld(), v3 = "v3.test:54550"; w.chain[v3] = "f".repeat(64);
  const d = await R.dial("http://" + v3, { fetch: w.fetch, timeoutMs: 200, maxBytes: 65536 }), v = publicValidatorWatch(await round(w), NOW, { seedsConfigured: 3 });
  check("OR2-SAME-KEY-OTHER-CHAIN a validator that answers for another chain is no answer here", !d.answered && d.height === null && v.no_answer === 1 && v.answered_as_listed === 19 && v.at_seed_height === 19, [d, v]);
  const u = async (url, i) => /v4\.test/.test(url) && /getChainIdentity/.test((i && i.body) || "") ? new Response("no", { status: 503 }) : w.fetch(url, i), x = await R.dial("http://v4.test:54550", { fetch: u, timeoutMs: 200, maxBytes: 65536 });
  check("OR2 with its chain not confirmed a validator has its key and no height", x.answered && x.key !== null && x.height === null, x);
}
{
  const w = gatedWorld(); w.rows = w.list().concat([{ address: "0x" + "e".repeat(64), status: "2", connectionUrl: "" }]);
  let recorded = null; const r = await round(w, { growth: { record: (at, keys) => { recorded = keys; }, summary: () => ({ today: 1, week: 1, month: 1, since: NOW, reason: null }) } }), o = oc(r);
  check("OR3 a list with rows the block does not name is reported, not agreed", !r.list.agreed && o.state === "gateway_reported" && o.active === 21 && o.seeds_agreed === null, o);
  check("OR3 it enters no first-agreed record, gives no first-agreed figure, and the row no block names is no stand-in candidate; the named ones are kept as such, not as agreed", recorded === null && o.first_agreed_today === null && /two public seeds return alike/.test(o.first_agreed_reason) && r.counted
    && (() => { const c = nextCandidates([], r.witnessFacts) || []; return r.witnessFacts.basis === POOL_BASIS && c.length > 0 && !c.some((x) => x.key === "e".repeat(64)) && r.witnessFacts.rows.find((x) => x.key === "e".repeat(64)).named === false; })(), [recorded, o, r.witnessFacts]);
  check("OR3 a key can still be looked up on it, with its state", (() => { const l = listedStatus(r, "0x" + "e".repeat(64), NOW, { seedsConfigured: 3 }); return l.state === "gateway_reported" && l.status === "ACTIVE" && l.listed_by === "gateway"; })());
}
{
  // R4-HEAD-ERROR-PROVENANCE: a fault of DNO's own in the read of the heads stays one; a node that does not answer stays that.
  const w = gatedWorld(), body = (i) => (i && i.body) || "", bad = async (u, i) => { if (/getLastBlockNumber/.test(body(i))) throw new TypeError("resp.body.getReader is not a function"); return w.fetch(u, i); };
  const r = await round(w, { fetch: bad }), by = Object.fromEntries(r.list.reads ? r.list.reads.map((x) => [x.name, x.listError]) : (r.reads || []).map((x) => [x.name, x.listError]));
  const direct = await R.readList({ seeds, resolveOrigin: w.resolveOrigin, fetch: bad }), d = Object.fromEntries(direct.reads.map((x) => [x.name, x.listError]));
  check("R4-HEAD-ERROR-PROVENANCE a fault in the head reads is DNO's own, for each seed, and the gateway's read keeps its own result", names.every((n) => d[n] === "internal error") && d.gateway === null, [d, by]);
  const g = gatedWorld(), quiet = async (u, i) => { if (/getLastBlockNumber/.test(body(i)) && new URL(u).host === host(0)) throw new Error("connection refused"); return g.fetch(u, i); };
  const q = Object.fromEntries((await R.readList({ seeds, resolveOrigin: g.resolveOrigin, fetch: quiet })).reads.map((x) => [x.name, x.listError]));
  check("R4-HEAD-ERROR-PROVENANCE a seed that gives no height is no fault of DNO's, and the others are untouched", q[names[0]] !== "internal error" && q[names[1]] === null && q[names[2]] === null, q);
}
{
  // R4-RESOLUTION-DEADLINE: a name lookup that never ends, ends late, or breaks.
  const w = gatedWorld(), t0 = Date.now(), first = new URL(seeds[0].url).href.replace(/\/$/, ""); let late = null;
  const never = await R.readList({ seeds, fetch: w.fetch, lookupTimeoutMs: 60, resolveOrigin: (u) => u === seeds[0].url ? new Promise((ok) => { late = () => ok(first); }) : w.resolveOrigin(u) });
  const took = Date.now() - t0, asked = w.asked.filter((x) => x.host === host(0)).length; late(); await new Promise((ok) => setTimeout(ok, 30));
  const n = Object.fromEntries(never.reads.map((x) => [x.name, x.listError]));
  check("R4-RESOLUTION-DEADLINE a lookup that never ends is given up, the two other seeds still give the block", took < 3000 && /not resolved/.test(n[names[0]]) && never.block && never.block.keys.length === 19, [took, n]);
  check("R4-RESOLUTION-DEADLINE an answer that comes later sends nothing to that seed", asked === 0 && w.asked.filter((x) => x.host === host(0)).length === 0);
  const broken = Object.fromEntries((await R.readList({ seeds, fetch: w.fetch, resolveOrigin: async (u) => { if (u === seeds[1].url) throw new TypeError("x is not a function"); if (u === seeds[2].url) throw new Error("ENOTFOUND"); return null; } })).reads.map((x) => [x.name, x.listError]));
  check("R4-RESOLUTION-DEADLINE a fault in the lookup is DNO's own; an unresolved or refused name is not", broken[names[1]] === "internal error" && /not resolved/.test(broken[names[2]]) && /not resolved/.test(broken[names[0]]), broken);
}
{
  // QUALIFICATION-SAME-ROUND, the reads themselves: whose own heights the round holds, and by which rule.
  const N = "QUALIFICATION-SAME-ROUND ", w = gatedWorld(), byName = (r) => Object.fromEntries(r.own.map((x) => [x.name, x.height === null ? x.error : x.height]));
  const list = [{ ...seeds[0] }, { ...seeds[1], exclude: "it answers for another chain" }, { ...seeds[2], url: "http://other.test:54550" }], l = await R.readList({ seeds: list, resolveOrigin: w.resolveOrigin, fetch: w.fetch });
  check(N + "a seed the round leaves out and an address that is not the configured one give no height; nothing is asked there", J(byName(l)) === J({ [names[0]]: 38034, [names[1]]: "it answers for another chain", [names[2]]: "not a configured seed" }) && !w.asked.some((x) => x.host === "other.test:54550" || x.host === host(1)), byName(l));
  const v = gatedWorld(); v.headOf[host(0)] = 38000; v.noOwn.add(host(1)); const same = await Promise.all([0, 1, 2].map((i) => R.readSeed(node(i), { fetch: v.fetch }))), r = await round(v);
  check(N + "each height is what the public reading's own read of that seed gives, and the median is the upper one of those that count", J(r.cohort.seeds.map((s) => s.height)) === J(same.map((s) => s.block)) && J(r.cohort.seeds.map((s) => s.height)) === J([38000, null, 38034]) && r.cohort.heights === 2 && r.cohort.height === 38034, r.cohort);
  const without = await round(gatedWorld(), { readList: async (o) => { const x = await R.readList(o); delete x.own; return x; } });
  check(N + "a list read that brings no own heights qualifies nobody", without.cohort === null && without.counted === true && without.witnessFacts === null);
  const f = gatedWorld(), broken = async (u, i) => { if (/getPeerlist/.test((i && i.body) || "")) throw new TypeError("x is not a function"); return f.fetch(u, i); }, q = await round(f, { fetch: broken });
  check(N + "a fault of DNO's own in these reads is counted as its own, admits nobody, and leaves the list as it is", q.faults.list === 3 && q.cohort.heights === 0 && q.witnessFacts === null && oc(q).state === "gateway_reported", [q.faults, q.cohort]);
}
console.log(`\n[OPEN_READS] ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
