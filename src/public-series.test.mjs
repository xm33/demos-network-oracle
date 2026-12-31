// GET /series: gaps stay gaps, a network change starts a new record, and nothing but counts, heights and times leaves.
import { Database } from "bun:sqlite";
import { readFileSync } from "node:fs";
import Ajv from "ajv";
import addFormats from "ajv-formats";
import { seriesFixture } from "../tools/homepage-preview/series-fixture.mjs";
import { createPublicSeries, seriesNetwork, SERIES_WINDOWS, SERIES_SLOT_MS } from "./public-series.mjs";
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + JSON.stringify(got))); } };
const NOW = Date.parse("2026-12-28T12:10:00Z"), HOUR = 3600000, OPT = { intervalMs: 20000, seedNames: ["a", "b"], heightsSince: 0 };
function fresh() {
  const db = new Database(":memory:");
  db.run("CREATE TABLE public_node_history (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, status TEXT NOT NULL, median_block INTEGER, node_states TEXT NOT NULL)");
  return db;
}
const add = (db, ts, status, h, states = []) => db.prepare("INSERT INTO public_node_history (ts, status, median_block, node_states) VALUES (?, ?, ?, ?)").run(ts, status, h, JSON.stringify(states));

{
  const db = fresh(), s = createPublicSeries(db, "demos-testnet", NOW);
  check("an empty record is all gaps: no zero is invented", s.read("24h", NOW, OPT).validators.points.every((p) => p.active === null) && s.read("24h", NOW, OPT).reading.buckets.every((b) => b.rounds === 0 && b.height === null) && s.read("24h", NOW, OPT).validators.since === null);
}
{
  const db = fresh(), s = createPublicSeries(db, "demos-testnet", NOW);
  add(db, NOW - 5 * 60000, "stable", 100, [{ name: "a", ok: true, latency: 30, identity: "0xsecretkey", block: 100 }, { name: "b", ok: false, latency: null }, { name: "zz", ok: true, latency: 1 }]);
  add(db, NOW - 4 * 60000, "unknown", null, [{ name: "a", ok: true, latency: 50 }, { name: "b", ok: false }]);
  add(db, NOW - 3 * HOUR, "degraded", 90);
  s.recordValidators({ observedAt: NOW - 2 * HOUR, active: 35, asListed: 6, watchAt: NOW });
  s.recordValidators({ observedAt: NOW - 60000, active: 0, asListed: 0 });
  const r = s.read("24h", NOW, OPT), last = r.reading.buckets.at(-1);
  check("24 h is 49 half-hour buckets, the oldest and the current one partial", r.reading.buckets.length === 49 && r.validators.points.length === 49 && last.t === "2026-12-28T12:00:00.000Z", r.reading.buckets.length);
  check("a bucket counts its rounds by status and keeps the last height that was read", last.rounds === 2 && last.stable === 1 && last.unknown === 1 && last.height === 100 && last.expected === 30, last);
  check("a bucket without a round is a gap with its expected rounds", r.reading.buckets.at(-2).rounds === 0 && r.reading.buckets.at(-2).expected === 90 && r.reading.buckets.at(-2).height === null, r.reading.buckets.at(-2));
  check("an agreed zero is 0, an unread bucket is null", r.validators.points.at(-1).active === 0 && r.validators.points.at(-2).active === null && r.validators.points.some((p) => p.active === 35));
  const a = r.reading.seeds[0].buckets.at(-1), b = r.reading.seeds[1].buckets.at(-1);
  check("each configured seed: asked, answered and the median response time; a silent seed has no time", a.asked === 2 && a.answered === 2 && a.ms === 50 && b.asked === 2 && b.answered === 0 && b.ms === null, [a, b]);
  check("only configured seeds are named, and no key or per-node height leaves", r.reading.seeds.length === 2 && !/secret|identity|0x|zz/.test(JSON.stringify(r)));
}
{
  const db = fresh(), s = createPublicSeries(db, "demos-testnet", NOW), t = Math.floor(NOW / SERIES_SLOT_MS) * SERIES_SLOT_MS;
  s.recordValidators({ observedAt: t, active: 35, asListed: 6, watchAt: NOW });
  s.recordValidators({ observedAt: t + 60000, active: null, asListed: 4 });
  const row = () => db.query("SELECT * FROM public_validator_series").all();
  check("a round without an agreed list never replaces an agreed count", row().length === 1 && row()[0].active === 35 && row()[0].observed_at === t, row());
  s.recordValidators({ observedAt: t + 120000, active: 36, asListed: null });
  check("within a slot the latest agreed count is kept, also when it is lower later", row().length === 1 && row()[0].active === 36 && row()[0].as_listed === null);
  check("a value that is not a whole count is not stored as one", s.recordValidators({ observedAt: t + SERIES_SLOT_MS, active: -1 }) && row()[1].active === null && s.recordValidators({ observedAt: NaN, active: 1 }) === false);
}
{
  const db = fresh(); add(db, NOW - 2 * HOUR, "stable", 5000);
  const one = createPublicSeries(db, "demos-testnet", NOW - HOUR); one.recordValidators({ observedAt: NOW - HOUR, active: 35, asListed: 6, watchAt: NOW });
  check("the first label keeps the rows already recorded", one.since() === 0 && one.read("24h", NOW, OPT).reading.buckets.some((b) => b.height === 5000));
  const two = createPublicSeries(db, "demos-mainnet", NOW - 600000), before = two.read("24h", NOW, OPT);
  check("a new network starts empty: no testnet height, status or validator count is carried over", before.network === "demos-mainnet" && before.reading.buckets.every((b) => b.rounds === 0 && b.height === null) && before.validators.points.every((p) => p.active === null) && before.validators.since === null);
  check("rounds before the change are not reported as missed", before.reading.buckets.slice(0, -1).every((b) => b.expected === 0));
  const again = createPublicSeries(db, "demos-mainnet", NOW);
  check("a restart keeps the start of the record", again.since() === NOW - 600000);
  const back = createPublicSeries(db, "demos-testnet", NOW);
  check("changing back never mixes the rounds between the changes in", back.since() === NOW && back.read("24h", NOW, OPT).reading.buckets.every((b) => b.rounds === 0));
}
{
  const db = fresh(), s = createPublicSeries(db, "demos-testnet", NOW);
  for (const [w, n] of [["24h", 49], ["7d", 85], ["30d", 91], ["1y", 92]]) check(w + " has a bounded number of points", s.read(w, NOW, OPT).validators.points.length === n, s.read(w, NOW, OPT).validators.points.length);
  check("the per-round rows are not aggregated over a year", s.read("1y", NOW, OPT).reading === null && s.read("7d", NOW, OPT).reading.seeds === null);
  let threw = 0; for (const w of ["2h", "", "__proto__", "constructor"]) try { s.read(w, NOW, OPT); } catch (e) { threw += e instanceof RangeError; }
  check("an unknown window is refused", threw === 4);
  const first = s.read("24h", NOW, OPT); add(db, NOW - 1000, "stable", 7);
  check("an answer is reused for its cache time, then read again", s.read("24h", NOW + 1000, OPT) === first && s.read("24h", NOW + SERIES_WINDOWS["24h"].cacheMs, OPT) !== first);
}
{
  const none = createPublicSeries(null, "demos-testnet", NOW);
  check("without a store the answer is an error, never an empty history", typeof none.read("24h", NOW, OPT).error === "string" && !none.available() && none.recordValidators({ observedAt: NOW, active: 1 }) === false);
  const db = fresh(), s = createPublicSeries(db, "demos-testnet", NOW); db.close();
  check("a failed read is an error, never zeros", typeof s.read("24h", NOW, OPT).error === "string");
  let bad = 0; for (const v of ["demos-mainet", "mainnet", "Main Net", "a/b", "-x", "x".repeat(41)]) try { seriesNetwork(v); } catch { bad++; }
  check("only the two known labels start, a misspelled one never does, and defaults to demos-testnet", bad === 6 && seriesNetwork("") === "demos-testnet" && seriesNetwork(undefined) === "demos-testnet" && seriesNetwork("demos-mainnet") === "demos-mainnet");
}
const CHAIN = (c) => ({ chainId: 1, genesisHash: c.repeat(64) });
{
  // MA2: rows of unknown origin, a new genesis under the same label, and going back.
  const db = fresh(); add(db, NOW - 2 * HOUR, "stable", 5000);
  const m = createPublicSeries(db, "demos-mainnet", NOW - HOUR, CHAIN("a"));
  check("MA2-FIRST-BOOT-OLD-DB a pinned chain never takes rows recorded before it", m.since() === NOW - HOUR && m.read("24h", NOW, OPT).reading.buckets.every((b) => b.rounds === 0));
  m.recordValidators({ observedAt: NOW - HOUR + 1000, active: 9, asListed: 3, watchAt: NOW - HOUR + 9000 }); m.recordBlock({ height: 1, at: NOW - 3 * HOUR, keys: ["x"] });
  const n = createPublicSeries(db, "demos-mainnet", NOW - 1000, CHAIN("b")), r = n.read("24h", NOW, OPT);
  check("MA2-SAME-LABEL-NEW-GENESIS a relaunched chain starts empty", r.chain.genesis === "b".repeat(64) && r.validators.points.every((p) => p.active === null && p.named === undefined) && r.validators.since === null && r.validators.first_block === null, r.validators);
  const back = createPublicSeries(db, "demos-mainnet", NOW, CHAIN("a")).read("24h", NOW, OPT);
  check("MA2-A-B-A the start of the record is never older than its points", back.validators.since === null && back.validators.points.every((p) => p.active === null) && back.validators.first_block.height === 1, back.validators.since);
}
{
  const db = fresh(), s = createPublicSeries(db, "demos-testnet", 0), t = Math.floor(NOW / SERIES_SLOT_MS) * SERIES_SLOT_MS - SERIES_SLOT_MS, last = () => s.read("24h", NOW + 60000 * k++, OPT).validators.points.find((p) => p.active !== null); let k = 0;
  s.recordValidators({ observedAt: t, active: 39, asListed: 5, watchAt: t + 7000 }); s.recordValidators({ observedAt: t + 60000, active: null });
  const p = last();
  check("MA4-INTRA-BUCKET-GAP a failed round is counted beside the kept value", p.active === 39 && p.rounds === 2 && p.rounds_with_list === 1, p);
  check("MA5-TWO-CLOCKS the watch has its own time", p.t === new Date(t).toISOString() && p.answered_at === new Date(t + 7000).toISOString(), p);
  s.recordValidators({ observedAt: t + 30000, active: 34 }); s.recordValidators({ observedAt: t + 60000, active: 34 });
  const q = last(); check("MA4-OUT-OF-ORDER an older or repeated round changes nothing", q.active === 39 && q.rounds === 2, q);
  s.recordValidators({ observedAt: t + 90000, active: 31, asListed: 4 });
  const d = last(); check("MA4-LATER-DECREASE a later lower count is kept, and an answer without a time is not", d.active === 31 && d.rounds === 3 && d.answered_as_listed === null && d.answered_at === null, d);
}
{
  const at = NOW + 10 * 60000, db = fresh(), s = createPublicSeries(db, "demos-testnet", 0); add(db, at - 24 * HOUR + 1000, "stable", 1); add(db, at - 24 * HOUR - 1000, "stable", 2); add(db, at, "stable", 3);
  const r = s.read("24h", at, OPT), b = r.reading.buckets;
  check("MA6-PARTIAL-START the window is the full 24 hours and nothing older", Date.parse(r.to) - Date.parse(r.from) === 24 * HOUR && b[0].t === r.from && b[0].rounds === 1 && b[0].height === 1, b[0]);
  const e = createPublicSeries(db, "demos-testnet", 0).read("24h", NOW + 30 * 60000, OPT), edge = fresh(); add(edge, NOW, "stable", 1);
  const z = createPublicSeries(edge, "demos-testnet", 0).read("24h", Math.floor(NOW / 1800000) * 1800000, OPT); add(edge, Math.floor(NOW / 1800000) * 1800000, "stable", 1);
  const y = createPublicSeries(edge, "demos-testnet", 0).read("24h", Math.floor(NOW / 1800000) * 1800000, OPT).reading.buckets.at(-1);
  check("MA6-BOUNDARY-ROUND expected is never below the rounds recorded", y.rounds === 1 && y.expected === 1 && [...b, ...e.reading.buckets, ...z.reading.buckets].every((x) => x.expected >= x.rounds), y);
}
{
  // R2-3: a window that starts inside a slot counts the rounds it holds, not the slot's; and a slot shared by two records.
  const B = Math.floor(NOW / SERIES_SLOT_MS) * SERIES_SLOT_MS, sum = (r) => r.validators.points.reduce((a, p) => [a[0] + p.rounds, a[1] + p.rounds_with_list], [0, 0]).join("/");
  for (const [second, want] of [[31, "1/1"], [null, "1/0"]]) {
    const s = createPublicSeries(fresh(), "demos-mainnet", B - 24 * HOUR, CHAIN("a")); s.recordValidators({ observedAt: B + 10000, active: 39 }); s.recordValidators({ observedAt: B + 70000, active: second });
    const r = s.read("24h", B + 30000 + 24 * HOUR, OPT), last = r.validators.points.find((p) => p.active !== null);
    check("R2-PARTIAL-SLOT " + (second === null ? "VALID-NULL" : "VALID-VALID"), sum(r) === want && (second === null ? !last : last.active === 31), [sum(r), last]);
    const db = fresh(), a = createPublicSeries(db, "demos-mainnet", B, CHAIN("a")); a.recordValidators({ observedAt: B + 10000, active: 39 }); createPublicSeries(db, "demos-mainnet", B + 60000, CHAIN("b"));
    const back = createPublicSeries(db, "demos-mainnet", B + 120000, CHAIN("a")); back.recordValidators({ observedAt: B + 150000, active: second });
    check("R2-EPOCH-SAME-SLOT " + (second === null ? "UNAVAILABLE" : "AGREED"), sum(back.read("24h", B + 240000, OPT)) === want, sum(back.read("24h", B + 240000, OPT)));
  }
  const s = createPublicSeries(fresh(), "demos-testnet", 0); for (let i = 0; i < 200; i++) s.recordValidators({ observedAt: B + i * 60000, active: i % 4 ? 5 : null });
  check("the rounds of all points add up to the rounds made, over many slots and buckets", ["24h", "7d", "30d", "1y"].every((w) => sum(s.read(w, B + 200 * 60000, OPT)) === "200/150"), sum(s.read("24h", B + 200 * 60000, OPT)));
}
{
  // MA7: the published schema fits what the store and the preview's fixture give, and refuses a wrong body.
  const ajv = new Ajv({ allErrors: true, allowUnionTypes: true, strict: false }); addFormats(ajv); const ok = ajv.compile(JSON.parse(readFileSync(new URL("../series.schema.json", import.meta.url), "utf8")));
  const db = fresh(), s = createPublicSeries(db, "demos-mainnet", NOW - HOUR, CHAIN("a")); add(db, NOW - 1000, "stable", 5, [{ name: "a", ok: true, latency: 3 }]);
  s.recordValidators({ observedAt: NOW - 2000, active: 20, asListed: 10, watchAt: NOW - 1000 }); s.recordBlock({ height: 1, at: NOW - 3 * HOUR, keys: ["x", "y"] });
  const bad = []; for (const w of Object.keys(SERIES_WINDOWS)) { if (!ok(s.read(w, NOW, OPT))) bad.push([w, ok.errors[0]]); for (const o of [{}, { network: "demos-mainnet", named: { steps: [[NOW - 5 * 24 * HOUR, 7]], listedFrom: NOW - HOUR } }]) if (!ok(seriesFixture(w, NOW, o))) bad.push(["fixture " + w, ok.errors[0]]); }
  check("MA7 every window fits series.schema.json, and so does the preview's fixture", bad.length === 0, bad);
  const x = structuredClone(s.read("24h", NOW, OPT)); delete x.validators.points.find((p) => p.named).block; const y = structuredClone(s.read("24h", NOW, OPT)); y.reading.buckets[0].height = -1;
  check("MA7 a count without its block and a negative height are refused", !ok(x) && !ok(y));
}
{
  // R4-PARTIAL-END-COUNTERS: both ends of the window are clipped by the attempt's own time.
  const slot = Math.floor(NOW / SERIES_SLOT_MS) * SERIES_SLOT_MS, mk = () => createPublicSeries(fresh(), "demos-testnet", 0), sum = (r) => r.validators.points.reduce((a, p) => [a[0] + p.rounds, a[1] + p.rounds_with_list], [0, 0]).join("/");
  const s = mk(); s.recordValidators({ observedAt: slot + 10000, active: 30 }); s.recordValidators({ observedAt: slot + 70000, active: null });
  check("R4-PARTIAL-END-COUNTERS an attempt later than the time asked for is not counted", sum(s.read("24h", slot + 30000, OPT)) === "1/1", sum(s.read("24h", slot + 30000, OPT)));
  check("R4-PARTIAL-END-COUNTERS once its time has come it is, once", sum(s.read("7d", slot + 80000, OPT)) === "2/1");
  const e = mk(), span = 24 * 3600000, end = slot + 200000; [end - span - 1000, end - span, end - 1000, end, end + 1000].forEach((t) => e.recordValidators({ observedAt: t, active: 30 }));
  check("R4-PARTIAL-END-COUNTERS both edges count what lies inside the window, boundaries included, nothing twice", sum(e.read("24h", end, OPT)) === "3/3", sum(e.read("24h", end, OPT)));
}
console.log(`[PUBLIC_SERIES] ${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
