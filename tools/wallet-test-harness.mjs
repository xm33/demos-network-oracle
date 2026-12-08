// Isolated checker harness: never imports/runs the agent, connects a wallet or sends a notice.
import assert from "node:assert/strict";
import { balanceUsesOs, readWalletBalance } from "../src/wallet-policy.mjs";

export const ADDRESS = "0x" + "ab".repeat(32);
export const account = balance => ({pubkey: ADDRESS, nonce: 7, balance});

export async function runBalanceChecks(source, steps) {
  const first = "async function checkBalance(", next = "\nasync function probeFleetVersions(";
  assert.equal(source.split(first).length - 1, 1);
  const start = source.indexOf(first), end = source.indexOf(next, start);
  assert.ok(start >= 0 && end > start);
  const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor;
  const run = new AsyncFunction("steps", "readWalletBalance", "balanceUsesOs", "ADDRESS", `
    const AGENT_WALLET = ADDRESS;
    const LOW_BALANCE_THRESHOLD = 500, CRITICAL_BALANCE_THRESHOLD = 100;
    let lastKnownBalance = 123, balanceAlertLevel = null, current;
    const notices = [], logs = [], states = [], calls = [];
    const log = line => logs.push(line);
    const sendTelegram = async line => { notices.push(line); };
    const withTimeout = async promise => await promise;
    const demos = {
      rpc_url: 'https://first.example',
      getAddressInfo() { throw Error('lossy SDK accessor must not be used'); },
      getNetworkInfo() { throw Error('cached SDK fork accessor must not be used'); },
      async nodeCall(name, args) {
        calls.push(name);
        if (name === 'getNetworkInfo') {
          if (current.networkError) throw Error('fixture network error');
          return Object.hasOwn(current, 'network') ? current.network
            : {forks:{osDenomination:{activated:current.fork}}};
        }
        if (name !== 'getAddressInfo' || args.address !== ADDRESS) throw Error('unexpected RPC');
        if (current.accountError) throw Error('fixture account error');
        if (current.switchDuringAccount) demos.rpc_url = 'https://second.example';
        return current.account;
      }
    };
    ${source.slice(start, end).trim()}
    for (const step of steps) {
      current = step; demos.rpc_url = step.rpc || 'https://first.example';
      await checkBalance(demos);
      states.push({balance:lastKnownBalance,level:balanceAlertLevel,notices:notices.length});
    }
    return {states,notices,logs,calls};
  `);
  return run(steps, readWalletBalance, balanceUsesOs, ADDRESS);
}
