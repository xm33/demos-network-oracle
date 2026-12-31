// A listed validator that stops answering, comes back, or lags: what DNO's round reads of it and what it publishes.
// Four cases of the operator's order of 30 December 2026. Transports are synthetic (node-cases.fixture.mjs) until the operator supplies
// their own. What the homepage draws from the same rounds: tools/homepage-preview/reading-check.mjs.
// Run: bun src/node-cases.test.mjs
import { nodeCases, SILENCE_MS, PROVENANCE } from "./node-cases.fixture.mjs";
import { WATCH_DEFAULTS, validatorsSentence } from "./validator-watch.mjs";
import { honestCounts } from "./home-lock.mjs";
import { publicLanguageHit } from "./banned-public-language.mjs";
let pass = 0, fail = 0;
const J = JSON.stringify, check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + J(got).slice(0, 700))); } };
const counts = (r) => { const v = r.validator_watch; return [v.watched, v.answered_as_listed, v.answered_other_key, v.no_answer, v.answered_no_key, v.not_dialed]; };
// Everything a visitor can be told of a round, without the time it was made: the two published objects and the sentence without JavaScript.
const told = (r) => J([r.on_chain_validators, r.validator_watch, validatorsSentence(r.on_chain_validators, r.validator_watch, 8)]).replace(/\d{4}-\d\d-\d\dT[\d:.]+Z|\d\d:\d\d:\d\d UTC/g, "TIME");
const FORBIDDEN = /\b(offline|online|down|healthy|unhealthy|reject\w*|refus\w*|timeout|timed out|firewall|ECONN\w*)\b/i;
console.log("[NODE_CASES] provenance: " + PROVENANCE + "; the agent's own limit per call is " + WATCH_DEFAULTS.timeoutMs + " ms");

const c = await nodeCases();
await c.answers(); const before = await c.round();
check("start: all 20 listed validators answer as their own key", J(counts(before)) === J([20, 20, 0, 0, 0, 0]) && before.validator_watch.at_seed_height === 20, counts(before));

// NO-ANSWER-REJECT: the host is up, the node's port refuses.
await c.refuses(); const refused = await c.round();
check("NO-ANSWER-REJECT in the next round it is counted under no_answer, and no longer among those that answered", J(counts(refused)) === J([20, 19, 0, 1, 0, 0]) && refused.at - before.at === 60000, counts(refused));
check("NO-ANSWER-REJECT the list still shows it: 20 ACTIVE, by the gateway's own read", refused.on_chain_validators.active === 20 && refused.on_chain_validators.state === "gateway_reported", refused.on_chain_validators);
check("NO-ANSWER-REJECT nothing published says offline, down, healthy or online for it, or how the connection failed", !FORBIDDEN.test(told(refused)) && !publicLanguageHit(told(refused)), (told(refused).match(FORBIDDEN) || [])[0]);

// DIAL-OUTCOME-SPLIT: a fast refusal, an unreachable host, three seconds of silence and a hang-up after three seconds are one public
// outcome. Each case is the second round of a record of its own, made at the same time, so the bodies can be compared whole.
const second = async (end, more) => { const x = await nodeCases(); await x.answers(); await x.round(); await end(x); const r = await x.round(more); await x.close(); return r; };
const [reject, unreachable, silent, hungUp] = [await second((x) => x.refuses()), await second((x) => x.unreachable()), await second((x) => x.silent(), { wait: SILENCE_MS }), await second((x) => x.hangsUp(SILENCE_MS))];
check("DIAL-OUTCOME-SPLIT the ends really differ: the refusal came at once, the silence and the hang-up took three seconds", reject.ms < 1500 && silent.ms >= SILENCE_MS - 50 && hungUp.ms >= SILENCE_MS - 50, [reject.ms, silent.ms, hungUp.ms]);
const whole = (r) => J([r.on_chain_validators, r.validator_watch, validatorsSentence(r.on_chain_validators, r.validator_watch, 8)]);
for (const [name, r] of [["a host that cannot be reached", unreachable], ["three seconds of silence", silent], ["a hang-up after three seconds, within the agent's own limit", hungUp]])
  check("DIAL-OUTCOME-SPLIT " + name + " is published byte for byte as the refusal is", counts(r)[3] === 1 && whole(r) === whole(reject), [r.validator_watch, reject.validator_watch]);
check("DIAL-OUTCOME-SPLIT the round itself keeps only the outcome, not the way it failed", !FORBIDDEN.test(J([silent.round.outcomes, hungUp.round.outcomes, silent.round.seedErrors])), silent.round.outcomes);

// REJOIN-NO-STALE-DOT: only a fresh answer with its own key, in a round of its own, counts it again.
await c.refuses(); const still = await c.round();
check("REJOIN-NO-STALE-DOT while it does not answer, no earlier answer stands in for it, round after round", J(counts(still)) === J([20, 19, 0, 1, 0, 0]) && still.validator_watch.round_at > refused.validator_watch.round_at, counts(still));
const own = c.node.key; c.node.key = "0x" + "9".repeat(64); await c.answers(); const other = await c.round();
check("REJOIN-NO-STALE-DOT an answer with another key does not bring it back", J(counts(other)) === J([20, 19, 1, 0, 0, 0]), counts(other));
c.node.key = own; const back = await c.round();
check("REJOIN-NO-STALE-DOT its own key in a new round does, and the round has its own round_at", J(counts(back)) === J([20, 20, 0, 0, 0, 0]) && back.validator_watch.round_at === new Date(back.at).toISOString() && back.validator_watch.round_at > other.validator_watch.round_at, [counts(back), back.validator_watch.round_at]);

// SEED-HEIGHT-LAG: it answers with its key and stands behind the seeds.
c.node.height = () => c.world.height - 400; const lag = await c.round(), v = lag.validator_watch;
check("SEED-HEIGHT-LAG it is counted under answered_as_listed and not under at_seed_height", v.answered_as_listed === 20 && v.at_seed_height === 19 && v.off_seed_height === 1 && v.no_answer === 0, v);
const body = (r) => ({ observed_at: new Date(r.at).toISOString(), publicNodes: [], on_chain_validators: r.on_chain_validators, validator_watch: r.validator_watch }), A = honestCounts({}, body(back), {}, false), B = honestCounts({}, body(lag), {}, false);
check("SEED-HEIGHT-LAG card A keeps the list's 20 and card B says 19, each with its own clock", A.gw.value === "20" && A.watch.value === "20" && B.gw.value === "20" && B.watch.value === "19" && /list read/.test(B.gw.clock) && /watch round/.test(B.watch.clock), [A, B]);
check("SEED-HEIGHT-LAG no published figure is the difference of the two", !Object.keys(v).concat(Object.keys(lag.on_chain_validators)).some((k) => /diff|missing|behind|gap|minus/i.test(k)) && !/\b(missing|behind|short of|minus|fewer than the list)\b/i.test(told(lag)), told(lag));
c.node.height = () => c.world.height - 25; const edge = await c.round();
check("SEED-HEIGHT-LAG the band's edge, 25 blocks, is still at the seeds' height", edge.validator_watch.at_seed_height === 20, edge.validator_watch.at_seed_height);
check("no case names a host, an address or a key in public", ![before, refused, unreachable, silent, hungUp, still, other, back, lag, edge].some((r) => /0x[0-9a-f]{8}|127\.0\.0\.1|\.test\b|demos\.sh/i.test(J([r.on_chain_validators, r.validator_watch]))));
await c.close();
console.log("\n[NODE_CASES] " + pass + " passed, " + fail + " failed (provenance: " + PROVENANCE + ")");
process.exit(fail ? 1 : 0);
