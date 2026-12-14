// Execution dry-run: build the real Jupiter swap transaction for the first chunk of the staged plan
// and simulate it on Solana mainnet for the given wallet. Nothing is signed or sent; no keys involved.
const jup = require('./jupiter');
const sol = require('./solana');
const { toRaw, round } = require('./util');

async function tokenBalance(wallet, mint) {
  const r = await sol.rpc('getTokenAccountsByOwner', [wallet, { mint }, { encoding: 'jsonParsed', commitment: 'confirmed' }]);
  const accts = (r && r.value) || [];
  let ui = 0, raw = 0n, address = null;
  for (const a of accts) {
    const ta = a.account.data.parsed.info.tokenAmount;
    raw += BigInt(ta.amount); ui += Number(ta.uiAmount || 0);
    if (!address) address = a.pubkey;
  }
  return { ui, raw: raw.toString(), address, accounts: accts.length };
}

async function buildSwap(quoteResponse, wallet) {
  const res = await fetch(jup.BASE + '/swap', {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ quoteResponse, userPublicKey: wallet, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.swapTransaction) throw new Error('Jupiter swap build failed: ' + (body.error || res.status));
  return body;
}

async function dryRun({ mint, wallet, tokens, decimals }) {
  const [held, usdcBefore] = await Promise.all([tokenBalance(wallet, mint), tokenBalance(wallet, jup.USDC)]);
  const out = { wallet, mint, chunkTokens: tokens, held: held.ui, enough: held.ui >= tokens };
  const q = await jup.quote(mint, toRaw(tokens, decimals));
  if (!q.ok) return { ...out, ok: false, stage: 'quote', error: q.error };
  out.quotedOutUsd = Number(q.outAmount) / 1e6;
  out.route = q.route;
  const built = await buildSwap(q.raw, wallet);
  out.txBytes = Buffer.from(built.swapTransaction, 'base64').length;
  out.lastValidBlockHeight = built.lastValidBlockHeight;
  // Ask the simulator for the post-swap state of every static account in the tx, then find this
  // wallet's USDC token account among them (it may not exist yet; Jupiter creates it in the tx).
  const keys = sol.staticKeys(built.swapTransaction);
  const watch = [...new Set([usdcBefore.address, ...keys].filter(Boolean))].slice(0, 40);
  const cfg = { encoding: 'base64', sigVerify: false, replaceRecentBlockhash: true, commitment: 'confirmed', accounts: { encoding: 'jsonParsed', addresses: watch } };
  const sim = await sol.rpc('simulateTransaction', [built.swapTransaction, cfg]);
  const v = sim.value;
  out.simulatedAtSlot = sim.context && sim.context.slot;
  out.ok = !v.err;
  out.simError = v.err ? JSON.stringify(v.err) : null;
  out.unitsConsumed = v.unitsConsumed;
  out.logsTail = (v.logs || []).filter((l) => /success|failed|error|insufficient/i.test(l)).slice(-4);
  let usdcAfter = null;
  (v.accounts || []).forEach((a) => {
    const info = a && a.data && a.data.parsed && a.data.parsed.info;
    if (info && info.mint === jup.USDC && info.owner === wallet) usdcAfter = (usdcAfter || 0) + Number(info.tokenAmount.uiAmount || 0);
  });
  if (usdcAfter !== null) {
    out.usdcBefore = usdcBefore.ui;
    out.usdcAfter = usdcAfter;
    out.simulatedOutUsd = round(usdcAfter - usdcBefore.ui, 6);
    out.simVsQuotePct = round((out.simulatedOutUsd / out.quotedOutUsd - 1) * 100, 3);
  }
  return out;
}

module.exports = { dryRun, tokenBalance };
