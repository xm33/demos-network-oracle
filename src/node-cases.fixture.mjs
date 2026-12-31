// One listed validator of a made-up mainnet whose node port stops and comes back, read by DNO's own round.
//
// The other validators, the seeds and the gateway are gated-world.fixture.mjs. The one node is a real listener on this machine's
// loopback, so a refused connection and a held one go through the runtime's own fetch. PROVENANCE: synthetic. When the operator gives
// the times of the same cases on nodes of their own, and the /health answers of those moments, those answers take this file's place;
// they hold public fields only, and no fixture says which validators are whose.
import { createServer } from "node:net";
import { createServer as httpServer } from "node:http";
import { MAINNET } from "./networks.mjs";
import { createOpenReads } from "./open-reads.mjs";
import { gatedWorld, GENESIS_AT } from "./gated-world.fixture.mjs";
import { runValidatorRound, createWatchHistory, publicOnChainValidators, publicValidatorWatch } from "./validator-watch.mjs";
import { nativeFetch } from "./public-safety.mjs";

export const PROVENANCE = "synthetic";
export const SILENCE_MS = 3000;
export const ROUND_MS = 60000;
const LISTED = "v7.test:54550", HEAD = 38034;
const listen = (server) => new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server.address().port)));

// answer(what) -> the body the node gives, or null for 403. The port is closed, held open without a word, or held and then hung up.
export async function nodeCases(startAt) {
  const w = gatedWorld({ height: HEAD }), reads = createOpenReads(MAINNET), names = Object.keys(MAINNET.seeds), history = createWatchHistory(3600000, ROUND_MS);
  const entry = w.nodes.get(LISTED), node = { key: entry.id, height: () => w.height, port: 0, server: null, sockets: new Set() };
  const track = (server) => { server.on("connection", (s) => { node.sockets.add(s); s.on("error", () => {}); s.on("close", () => node.sockets.delete(s)); }); return server; };
  async function stop() { for (const s of node.sockets) s.destroy(); if (node.server) await new Promise((r) => node.server.close(r)); node.server = null; }
  const http = () => track(httpServer((req, res) => {
    let body = ""; req.on("data", (d) => { body += d; }); req.on("end", () => {
      const call = body ? JSON.parse(body).params[0].message : req.url, say = (x) => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(x)); };
      if (call === "/publickey") return say(node.key);
      if (call === "getChainIdentity") return say({ result: 200, response: { chainId: MAINNET.chainId, genesisHash: MAINNET.genesisHash } });
      if (call === "getLastBlockNumber") return say({ result: 200, response: node.height() });
      res.statusCode = 403; res.end("Forbidden");
    });
  }));
  const free = createServer(); node.port = await listen(free); await new Promise((r) => free.close(r));   // a port of this machine nobody listens on
  const reopen = async (server) => { await stop(); node.server = server; await new Promise((resolve, reject) => { server.once("error", reject); server.listen(node.port, "127.0.0.1", resolve); }); };
  const here = () => "http://127.0.0.1:" + node.port;
  let now = startAt || (GENESIS_AT + HEAD * 10 + 5) * 1000, unreachable = false;
  const fetchOne = (url, init) => {
    if (new URL(url).origin !== here()) return w.fetch(url, init);
    if (unreachable) return Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: Object.assign(new Error("connect EHOSTUNREACH"), { code: "EHOSTUNREACH" }) }));
    return nativeFetch(url, init);
  };
  // One round, a minute after the last: { round, on_chain_validators, validator_watch, ms }. more.wait: the round's limit per call.
  async function round(more) {
    now += ROUND_MS; const at = now, from = Date.now();
    const r = await runValidatorRound(Object.assign({ seeds: names.map((n) => ({ name: n, url: MAINNET.seeds[n].url })), fetch: fetchOne, now: () => at, history, reference: () => ({ height: w.height, observedAt: at }),
      resolveOrigin: async (url) => new URL(url).host === LISTED ? here() : new URL(url).origin, seedKeys: new Set(names.map((n) => MAINNET.seeds[n].identity.slice(2))),
      readList: reads.readList, dial: reads.dial }, more && more.wait ? { timeoutMs: more.wait } : {}));
    return { round: r, at, ms: Date.now() - from, on_chain_validators: publicOnChainValidators(r, at, { seedsConfigured: 3 }), validator_watch: publicValidatorWatch(r, at, { seedsConfigured: 3 }) };
  }
  return {
    world: w, node, round, close: stop,
    answers: () => { unreachable = false; return reopen(http()); },
    refuses: async () => { unreachable = false; await stop(); },                                  // the host is up; nothing listens on the node's port
    unreachable: async () => { await stop(); unreachable = true; },                               // the firewall answers for the port
    silent: () => { unreachable = false; return reopen(track(createServer(() => {}))); },          // the port takes the connection and says nothing
    hangsUp: (ms) => { unreachable = false; return reopen(track(createServer((s) => { setTimeout(() => s.destroy(), ms); }))); }
  };
}
