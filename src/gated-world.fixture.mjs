// A made-up mainnet for the tests: three seeds, validators and the team's gateway, answering as the node repository at
// b9cf2136 does (gatewayPolicy.ts): /info, getValidators and getNetworkParameters are 403 when a node is asked directly.
import { MAINNET } from "./networks.mjs";
const OPEN = new Set(["getBlockByNumber", "getLastBlockNumber", "getPeerlist", "getChainIdentity"]);
export const GENESIS_AT = 1798137221;
export const hashAt = (n) => n.toString(16).padStart(64, "a");
export function gatedWorld({ height = 38034, validators = 20, online = 19 } = {}) {
  const w = { height, asked: [], gateway: true, down: new Set(), chain: {}, hash: {}, headHash: {}, headOf: {}, noOwn: new Set(), rows: null, onlineAt: null, fault: false };
  const key = (i) => (i + 16).toString(16).padStart(2, "0").repeat(32);
  w.key = key;
  w.nodes = new Map(Object.values(MAINNET.seeds).map((s, i) => [new URL(s.url).host, { id: s.identity }]));
  for (let i = 3; i < validators; i++) w.nodes.set(`v${i}.test:54550`, { id: "0x" + key(i) });
  const ids = [...w.nodes.values()].map((n) => n.id);
  w.list = () => w.rows || [...w.nodes].map(([host, n]) => ({ address: n.id, status: "2", connectionUrl: "http://" + host, stakedAmount: "1", firstSeen: 1 }));
  w.names = (h) => w.onlineAt ? w.onlineAt(h, ids) : ids.slice(0, h === 1 ? 7 : h < 30001 ? 8 : online);
  const reply = (response, result = 200) => Response.json({ result, response, require_reply: false, extra: "" }, { status: result });
  w.fetch = async (url, init) => {
    const u = new URL(url), method = (init && init.method) || "GET", call = method === "POST" ? JSON.parse(init.body).params[0] : null, what = call ? call.message : u.pathname;
    w.asked.push({ host: u.host, what });
    if (w.fault) throw new TypeError("resp.body.getReader is not a function");
    if (url === MAINNET.listUrl) { if (!w.gateway) throw new Error("connection refused"); return what === "getValidators" ? reply(w.list()) : what === "getValidatorSet" ? (w.setHistory ? reply({ blockNumber: call.data.blockNumber, effectiveFrom: 1, setHash: "0", validators: w.names(call.data.blockNumber).map((id) => ({ identity: id, stake: "1", status: "2", validAt: 0 })) }) : reply({ error: "history_unavailable" }, 410)) : reply("refused", 403); }
    const n = w.nodes.get(u.host); if (!n || w.down.has(u.host)) throw new Error("connection refused");
    if (what === "/publickey") return Response.json(n.names || n.id);
    if (!OPEN.has(what)) return new Response("Forbidden", { status: 403 });
    const head = w.headOf[u.host] || w.height;
    if (what === "getLastBlockNumber") return reply(head);
    if (what === "getChainIdentity") return reply({ chainId: w.chainId || MAINNET.chainId, genesisHash: w.chain[u.host] || MAINNET.genesisHash, genesisDataHash: "0" });
    // noOwn: hosts whose peerlist does not hold their own entry, so they give no height of their own, and still their blocks.
    if (what === "getPeerlist") return reply([...w.nodes].filter(([host]) => host !== u.host || !w.noOwn.has(host)).map(([host, p]) => ({ identity: p.id, connection: { string: "http://" + host }, sync: { status: true, block: host === u.host ? head : head + 40, block_hash: w.headHash[u.host] || hashAt(head) }, status: { online: true } })));
    const h = call.data.blockNumber;
    if (h > head) return reply("error", 404);
    return reply({ number: h, hash: w.hash[u.host] || hashAt(h), content: { timestamp: GENESIS_AT + h * 10, peerlist: w.names(h), ordered_transactions: [] }, validation_data: {} });
  };
  w.resolveOrigin = async (url) => new URL(url).origin;
  return w;
}
