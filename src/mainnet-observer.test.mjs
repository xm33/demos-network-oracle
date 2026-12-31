// On mainnet DNO is a public observer only: no wallet, no fleet cycle, no internal listener, no post, no alert.
// The parts of agent.mjs that decide this are taken from its text and run with stand-ins; nothing opens a socket.
// Run: bun src/mainnet-observer.test.mjs
import { readFileSync, writeFileSync, appendFileSync, existsSync, statSync, renameSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { networkProfile } from "./networks.mjs";
import { toPublicSignals } from "./signal-projection.mjs";
let pass = 0, fail = 0;
const check = (name, ok, got) => { if (ok) { pass++; console.log("  ok   " + name); } else { fail++; console.log("  FAIL " + name + (got === undefined ? "" : " :: " + JSON.stringify(got).slice(0, 400))); } };
const SRC = readFileSync(new URL("./agent.mjs", import.meta.url), "utf8");
const span = (a, b, from) => { const i = SRC.indexOf(a, from || 0), j = i < 0 ? -1 : SRC.indexOf(b, i); if (i < 0 || j < 0) throw new Error("agent.mjs has no '" + (i < 0 ? a : b) + "'"); return SRC.slice(i, j); };
const fn = (start) => { const i = SRC.indexOf("\n" + start); if (i < 0) throw new Error("agent.mjs has no '" + start + "'"); return SRC.slice(i + 1, SRC.indexOf("\n}\n", i) + 3); };
const main = networkProfile("demos-mainnet"), test = networkProfile(undefined), Async = (async () => {}).constructor;

// main(), from the start of the public loops to the point where the fleet cycle is defined.
const MODE = span("const PUBLIC_ONLY = ", "\n") + "\n", TAIL = span("  startPublicObservationLoop();\n  startValidatorWatchLoop();", "  async function cycle() {");
async function start(network, mnemonic, role) {
  const did = [], say = (n) => (...a) => { did.push(n + (typeof a[0] === "string" ? " " + a[0] : "")); };
  class Demos { constructor() { did.push("new Demos"); } async connect() { did.push("connect"); } async connectWallet() { did.push("connectWallet"); } getAddress() { return "address"; } }
  const role0 = { raw: role || null, normalized: null, effective: role === "bad" ? "config_error" : "primary", can_publish: role !== "bad", warning: null };
  const env = { NETWORK: network, MNEMONIC: mnemonic, Demos, startPublicObservationLoop: say("public loop"), startValidatorWatchLoop: say("validator loop"), startBlockBackfill: say("old blocks"), checkLatestVersion: async () => { did.push("version check"); }, setInterval: say("interval"),
    log: () => {}, logError: say("ERROR"), sendTelegram: async (t) => { did.push("telegram " + t); }, withTimeout: (p) => p, sleep: async () => {}, RPC_URL: "", INSTANCE_ROLE_CONFIG: role0, INSTANCE_ROLE_CAN_PUBLISH: role0.can_publish && !network.open,
    SUPERCOLONY_ENABLED: true, registerAgentProfile: say("profile"), sharedDb: null, latestHealthData: null, publish: null, dahrAttest: null, LOG_DIR: "", canPublish: null, CONSENSUS_ENABLED: true, initConsensus: say("consensus") };
  await new Async(...Object.keys(env), "var AGENT_WALLET;\n" + MODE + TAIL + "  reached();\n".replace("reached()", "checkLatestVersion.reached = true"))(...Object.values(env));
  return { did, cycle: env.checkLatestVersion.reached === true };
}
const LOOPS = ["public loop", "validator loop", "old blocks"];
{
  const m = await start(main, "a wallet is configured");
  check("on mainnet, with a wallet configured, only the public loops and the version check start", JSON.stringify(m.did) === JSON.stringify([...LOOPS, "version check", "interval"]) && !m.cycle, m);
  check("on mainnet no wallet is connected, nothing is registered, and no alert is sent about the role", !m.did.some((x) => /Demos|connect|profile|consensus|telegram|ERROR/.test(x)), m.did);
  const n = await start(main, undefined); check("on mainnet without a wallet it is the same", JSON.stringify(n) === JSON.stringify(m), n);
  const t = await start(test, "a wallet is configured"); check("on the testnet with a wallet the fleet cycle follows, as before", t.cycle && ["new Demos", "connect", "connectWallet"].every((x) => t.did.includes(x)) && !t.did.some((x) => /telegram|ERROR/.test(x)), t);
  const b = await start(test, "a wallet is configured", "bad"); check("on the testnet a wrong role is still reported", b.cycle && b.did.some((x) => /^telegram .*ROLE CONFIG ERROR/.test(x)), b.did);
  const o = await start(test, undefined); check("on the testnet without a wallet it stays a public observer", !o.cycle && JSON.stringify(o.did) === JSON.stringify(m.did), o);
}
// The internal listener: its routes are the testnet fleet's.
{
  const PART = span("  if (INTERNAL_PORT && INTERNAL_PORT === HEALTH_PORT) {", "  server.listen(HEALTH_PORT");
  const listen = (network, internal) => { const did = []; new Function("NETWORK", "INTERNAL_PORT", "HEALTH_PORT", "createServer", "safeHandle", "startFleetMachineSampler", "log", "logError", PART)(network, internal, 55225, () => ({ listen: (p, h) => did.push(h + ":" + p), on() {} }), () => null, () => did.push("sampler"), () => {}, () => did.push("ERROR")); return did.join(" "); };
  check("on mainnet the internal listener and the fleet's machine sampler do not start", listen(main, 55299) === "" && listen(main, 0) === "", listen(main, 55299));
  check("on the testnet they start on this machine's own address, as before", listen(test, 55299) === "127.0.0.1:55299 sampler" && listen(test, 0) === "", listen(test, 55299));
}
// The Telegram bot: its commands are the testnet fleet's.
{
  const asks = async (network) => { let asked = 0; const stop = new Error("stop"); const POLL = new Async("NETWORK", "TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "log", "logError", "fetch", "sleep", fn("async function pollTelegram() {") + "await pollTelegram();");
    try { await POLL(network, "made-up", "1", () => {}, () => {}, async () => { asked++; return { json: async () => ({ ok: true, result: [] }) }; }, async () => { throw stop; }); } catch (e) { if (e !== stop) throw e; } return asked; };
  check("on mainnet DNO does not ask Telegram for commands, though a bot is configured", (await asks(main)) === 0); check("on the testnet it asks, as before", (await asks(test)) === 1);
}
// The log is kept short by the loop that always runs.
{
  const dir = mkdtempSync(join(tmpdir(), "dno-log-")), file = join(dir, "agent.log"), LIMIT = 10 * 1024 * 1024;
  const LOOP = span("var MAX_LOG_SIZE = ", "\n") + "\n" + span("var MAX_LOG_BACKUPS = ", "\n") + "\n" + fn("function rotateLogIfNeeded() {") + fn("function startPublicObservationLoop() {");
  const round = async () => { let next = null, rounds = 0; new Function("LOG_FILE", "statSync", "renameSync", "log", "logError", "publicObservationCycle", "MONITOR_INTERVAL_MS", "setTimeout", LOOP + "startPublicObservationLoop();")(file, statSync, renameSync, (l) => appendFileSync(file, l + "\n"), () => {}, async () => { rounds++; }, 20000, (f) => { next = f; }); await new Promise((r) => setImmediate(r)); return { rounds, again: typeof next === "function" }; };
  writeFileSync(file, "x".repeat(1000)); const small = await round(); check("a small log is left alone, and the round runs", small.rounds === 1 && small.again && !existsSync(file + ".1") && statSync(file).size === 1000);
  writeFileSync(file, "x".repeat(LIMIT + 1)); const big = await round(); check("a log over 10 MB is put aside by the public loop, and the round runs", big.rounds === 1 && !existsSync(file) && statSync(file + ".1").size > LIMIT);
  for (let i = 0; i < 5; i++) { writeFileSync(file, "x".repeat(LIMIT + 1)); await round(); } check("three older logs are kept, not more", existsSync(file + ".3") && !existsSync(file + ".4"));
  check("the fleet cycle no longer does it", SRC.split("rotateLogIfNeeded();").length === 2);
  rmSync(dir, { recursive: true });
}
// The public signals are read from the public seeds: they do not wait for fleet data.
{
  const nodes = [{ name: "mainnet-node2", ok: true, block: 51000, height_source: "self" }, { name: "mainnet-node3", ok: false, error: "timeout" }], peer = { a: { identity: "0x" + "ab".repeat(32), online: true } };
  const signals = (data, seeds, peers) => new Function("latestPublicNodes", "discoveredPeers", "ownHeight", "truncIdentity", fn("function generateSignals(") + "return generateSignals;")(seeds, peers, (n) => n.block, (x) => x.slice(0, 6))(data, 10);
  const none = signals(null, nodes, peer);
  check("without fleet data the three public signals are there", JSON.stringify(toPublicSignals(none).map((s) => s.type).sort()) === '["discovered_validators","public_network_block","public_node_offline"]', none);
  check("without fleet data nothing is said about a fleet but that there is none", JSON.stringify(none.filter((s) => !toPublicSignals([s]).length).map((s) => s.type)) === '["no_data"]', none);
  check("before the first round there is no public signal", toPublicSignals(signals(null, null, {})).length === 0);
  const fleet = { nodeReports: [{ name: "n", online: true, ready: true, syncOk: true, identityMatch: true, blockHeight: 9, issues: [] }] };
  check("with fleet data the public signals are the same", JSON.stringify(toPublicSignals(signals(fleet, nodes, peer))) === JSON.stringify(toPublicSignals(none)));
}
console.log(`\n[MAINNET_OBSERVER] ${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
