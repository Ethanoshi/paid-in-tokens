// Minimal Solana JSON-RPC client (read-only, no keys, no signing).
const RPC = process.env.SOLANA_RPC || 'https://api.mainnet-beta.solana.com';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let id = 0;

async function rpc(method, params) {
  for (let attempt = 0; attempt < 4; attempt++) {
    let res;
    try {
      res = await fetch(RPC, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: ++id, method, params }),
      });
    } catch (e) { await sleep(1500); continue; }
    if (res.status === 429) { await sleep(3000); continue; }
    const body = await res.json();
    if (body.error) throw new Error('Solana RPC ' + method + ': ' + (body.error.message || JSON.stringify(body.error)));
    return body.result;
  }
  throw new Error('Solana RPC: too many retries on ' + method);
}

// Mint account straight from chain: authorities, supply, decimals, token program.
async function getMint(mint) {
  const r = await rpc('getAccountInfo', [mint, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  if (!r || !r.value) return null;
  const v = r.value;
  const info = v.data && v.data.parsed && v.data.parsed.info;
  if (!info) return { program: v.owner, parsed: false };
  return {
    program: v.data.program,           // 'spl-token' or 'spl-token-2022'
    mintAuthority: info.mintAuthority || null,
    freezeAuthority: info.freezeAuthority || null,
    supply: info.supply,
    decimals: info.decimals,
  };
}

async function getTx(signature) {
  return rpc('getTransaction', [signature, { encoding: 'jsonParsed', maxSupportedTransactionVersion: 0, commitment: 'confirmed' }]);
}

// Token balance changes per (owner, mint) from pre/post token balances.
function tokenDeltas(tx) {
  const m = new Map();
  const add = (b, sign) => {
    const owner = b.owner || ('account#' + b.accountIndex);
    const k = owner + '|' + b.mint;
    const cur = m.get(k) || { owner, mint: b.mint, decimals: b.uiTokenAmount.decimals, raw: 0n };
    cur.raw += sign * BigInt(b.uiTokenAmount.amount);
    m.set(k, cur);
  };
  (tx.meta.preTokenBalances || []).forEach((b) => add(b, -1n));
  (tx.meta.postTokenBalances || []).forEach((b) => add(b, 1n));
  return [...m.values()].filter((d) => d.raw !== 0n).map((d) => ({
    owner: d.owner, mint: d.mint, decimals: d.decimals, raw: d.raw.toString(),
    ui: Number(d.raw) / 10 ** d.decimals,
  }));
}

const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
function base58(bytes) {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const b of bytes) { if (b === 0) out = '1' + out; else break; }
  return out;
}
function compactU16(buf, o) {
  let v = 0, shift = 0, i = 0;
  for (;;) { const b = buf[o + i++]; v |= (b & 0x7f) << shift; if (!(b & 0x80)) break; shift += 7; }
  return [v, i];
}
// Static account keys of a serialized (legacy or v0) transaction, without any SDK.
function staticKeys(txBase64) {
  const buf = Buffer.from(txBase64, 'base64');
  let [nSig, l] = compactU16(buf, 0);
  let o = l + nSig * 64;
  if (buf[o] & 0x80) o += 1;       // v0 prefix
  o += 3;                           // header
  const [nKeys, l2] = compactU16(buf, o);
  o += l2;
  const keys = [];
  for (let i = 0; i < nKeys; i++) keys.push(base58(buf.subarray(o + i * 32, o + i * 32 + 32)));
  return keys;
}

module.exports = { rpc, getMint, getTx, tokenDeltas, staticKeys, base58, RPC };
