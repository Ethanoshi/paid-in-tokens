// Jupiter quote client (keyless). Read-only: we ask "what would this sell return right now?"
// No transaction is built or signed.
const BASE = (process.env.JUP_BASE || 'https://lite-api.jup.ag/swap/v1').replace(/\/$/, '');
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const MIN_GAP_MS = Number(process.env.JUP_MIN_GAP_MS || 1100);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let last = 0;
let chain = Promise.resolve();
let calls = 0;

async function rawQuote(inputMint, amountRaw, outputMint) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = last + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    const url = BASE + '/quote?inputMint=' + inputMint + '&outputMint=' + outputMint +
      '&amount=' + amountRaw + '&slippageBps=50&swapMode=ExactIn';
    let res;
    try { res = await fetch(url, { headers: { accept: 'application/json' } }); }
    catch (e) { await sleep(1500); continue; }
    calls++;
    if (res.status === 429) { await sleep(5000); continue; }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: body.error || ('Jupiter HTTP ' + res.status), code: body.errorCode || null };
    }
    const labels = [...new Set((body.routePlan || []).map((r) => r.swapInfo && r.swapInfo.label).filter(Boolean))];
    return {
      ok: true,
      inAmount: body.inAmount,
      outAmount: body.outAmount,
      priceImpactPct: Number(body.priceImpactPct || 0) * 100,
      route: labels,
      hops: (body.routePlan || []).length,
      slot: body.contextSlot || null,
      raw: body,
    };
  }
  return { ok: false, error: 'Jupiter: too many retries' };
}

// Serialized queue so we stay under the free rate limit.
function quote(inputMint, amountRaw, outputMint = USDC) {
  const run = chain.then(() => rawQuote(inputMint, amountRaw, outputMint));
  chain = run.catch(() => {});
  return run;
}

module.exports = { quote, USDC, BASE, stats: () => ({ calls }) };
