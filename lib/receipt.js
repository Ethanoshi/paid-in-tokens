// "I got paid in tokens": read the payment transaction from Solana, price it at the moment it landed
// with CoinGecko pool OHLCV, then compare with today's paper value and a live sell quote.
const cg = require('./coingecko');
const sol = require('./solana');
const { tokenData, sellQuote, historyPool } = require('./payout');
const { round, jst } = require('./util');

const SKIP = new Set([
  'So11111111111111111111111111111111111111112',   // wSOL
  'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v',  // USDC
  'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB',  // USDT
]);

async function priceAt(mint, poolAddress, ts) {
  // Try 1-minute candles first, then hourly, then daily.
  const tries = [['minute', 60], ['hour', 3600], ['day', 86400]];
  for (const [tf, sec] of tries) {
    try {
      const d = await cg.cached('/onchain/networks/solana/pools/' + poolAddress + '/ohlcv/' + tf +
        '?aggregate=1&limit=10&currency=usd&token=' + mint + '&before_timestamp=' + (ts + sec), 86400e3 * 30);
      const rows = (d.data.attributes.ohlcv_list || []).filter((r) => r[0] <= ts).sort((a, b) => b[0] - a[0]);
      if (rows.length && ts - rows[0][0] < sec * 3) {
        const [t, o, h, l, c] = rows[0];
        return { priceUsd: c, candleStart: t, timeframe: tf, low: l, high: h };
      }
    } catch (e) { /* fall through */ }
  }
  return null;
}

async function check({ signature, owner }) {
  const tx = await sol.getTx(signature);
  if (!tx) throw new Error('Transaction not found on Solana mainnet (or not confirmed yet).');
  if (tx.meta && tx.meta.err) throw new Error('This transaction failed onchain.');
  const deltas = sol.tokenDeltas(tx);
  let received = deltas.filter((d) => BigInt(d.raw) > 0n && !SKIP.has(d.mint));
  if (owner) received = received.filter((d) => d.owner === owner);
  if (!received.length) throw new Error(owner ? 'That wallet received no tokens in this transaction.' : 'No token was received in this transaction (SOL/USDC/USDT are skipped).');
  received.sort((a, b) => b.ui - a.ui);
  const pay = received[0];
  const t = await tokenData(pay.mint);
  const pool = historyPool(t);
  const then = pool ? await priceAt(pay.mint, pool.address, tx.blockTime) : null;
  const q = await sellQuote(t, pay.ui);
  const valueThen = then ? pay.ui * then.priceUsd : null;
  const paperNow = pay.ui * t.priceUsd;
  const senders = deltas.filter((d) => d.mint === pay.mint && BigInt(d.raw) < 0n).map((d) => d.owner);
  return {
    signature,
    explorer: 'https://solscan.io/tx/' + signature,
    slot: tx.slot,
    blockTime: tx.blockTime,
    blockTimeJst: jst(tx.blockTime),
    recipient: pay.owner,
    sender: senders[0] || null,
    token: { mint: pay.mint, name: t.name, symbol: t.symbol, image: t.image },
    amount: pay.ui,
    then: then ? { ...then, candleJst: jst(then.candleStart), valueUsd: valueThen } : null,
    now: { priceUsd: t.priceUsd, paperUsd: paperNow, changePct: valueThen ? round((paperNow / valueThen - 1) * 100, 1) : null },
    sellNow: q.ok ? { outUsd: q.outUsd, haircutPct: round((1 - q.outUsd / paperNow) * 100, 2), vsThenPct: valueThen ? round((q.outUsd / valueThen - 1) * 100, 1) : null, route: q.route } : { error: q.error },
    otherReceived: received.slice(1).map((d) => ({ mint: d.mint, owner: d.owner, amount: d.ui })),
    sources: {
      solana: ['getTransaction(' + signature.slice(0, 8) + '...) via ' + sol.RPC],
      coingecko: ['/onchain/networks/solana/tokens/{mint}', '/onchain/networks/solana/pools/{pool}/ohlcv/{minute|hour|day}?before_timestamp'],
      jupiter: ['/quote (read-only)'],
    },
  };
}

module.exports = { check, priceAt };
