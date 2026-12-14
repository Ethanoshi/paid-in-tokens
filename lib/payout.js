// Core analysis: what is a token payment worth on paper, what can you actually sell it for,
// how could you exit in stages, and what has holding this token looked like.
const cg = require('./coingecko');
const jup = require('./jupiter');
const sol = require('./solana');
const { toRaw, median, quantile, num, round } = require('./util');

const DAY = 86400;
const SIZE_IMPACT_LIMIT = 1.0;   // % worse than the small reference trade, per chunk
const DAILY_VOLUME_CAP = 0.10;   // sell at most 10% of 24h volume per day
const REF_USD = 50;              // small reference trade to read the executable price

const stripId = (id) => (id || '').replace(/^solana_/, '');

async function tokenData(mint) {
  const [tok, pools, info] = await Promise.all([
    cg.cached('/onchain/networks/solana/tokens/' + mint, 60e3),
    cg.cached('/onchain/networks/solana/tokens/' + mint + '/pools?page=1', 120e3),
    cg.cached('/onchain/networks/solana/tokens/' + mint + '/info', 600e3).catch(() => null),
  ]);
  const a = tok.data.attributes;
  const poolList = (pools.data || []).map((p) => {
    const pa = p.attributes, rel = p.relationships || {};
    const base = stripId(rel.base_token && rel.base_token.data.id);
    const quote = stripId(rel.quote_token && rel.quote_token.data.id);
    return {
      address: pa.address,
      name: pa.name,
      dex: rel.dex && rel.dex.data.id,
      reserveUsd: num(pa.reserve_in_usd) || 0,
      volume24Usd: num(pa.volume_usd && pa.volume_usd.h24) || 0,
      createdAt: pa.pool_created_at,
      side: base === mint ? 'base' : quote === mint ? 'quote' : null,
    };
  }).sort((x, y) => y.reserveUsd - x.reserveUsd);
  const ia = info && info.data && info.data.attributes;
  return {
    mint,
    name: a.name,
    symbol: a.symbol,
    decimals: a.decimals,
    coingeckoId: a.coingecko_coin_id || null,
    priceUsd: num(a.price_usd),
    marketCapUsd: num(a.market_cap_usd),
    fdvUsd: num(a.fdv_usd),
    totalReserveUsd: num(a.total_reserve_in_usd),
    volume24Usd: num(a.volume_usd && a.volume_usd.h24),
    image: a.image_url && a.image_url !== 'missing.png' ? a.image_url : null,
    pools: poolList,
    info: ia ? {
      holdersCount: ia.holders && ia.holders.count,
      top10Pct: num(ia.holders && ia.holders.distribution_percentage && ia.holders.distribution_percentage.top_10),
      mintAuthority: ia.mint_authority,
      freezeAuthority: ia.freeze_authority,
      gtScore: round(num(ia.gt_score), 1),
      devHoldingPct: num(ia.developer_holding_percentage),
      honeypot: ia.is_honeypot,
    } : null,
  };
}

// Pool used for price history: the one that actually trades (highest 24h volume). The deepest pool
// can be a fresh, idle pool with one day of candles (seen with ME: a $355K pool with $0 volume).
function historyPool(t) {
  const priced = t.pools.filter((p) => p.side);
  const pool = priced.length ? priced : t.pools;
  return pool.slice().sort((a, b) => (b.volume24Usd - a.volume24Usd) || (b.reserveUsd - a.reserveUsd))[0] || null;
}

// Daily closes in USD from the most traded pool, last ~180 days.
async function history(mint, pool) {
  if (!pool) return null;
  const d = await cg.cached('/onchain/networks/solana/pools/' + pool.address +
    '/ohlcv/day?aggregate=1&limit=181&currency=usd&token=' + mint, 3600e3);
  const rows = (d.data.attributes.ohlcv_list || []).map(([t, o, h, l, c, v]) => ({ t, c, v }))
    .filter((r) => r.c > 0).sort((x, y) => x.t - y.t);
  if (rows.length < 2) return { days: rows.length, pool: pool.name };
  const byT = new Map(rows.map((r) => [r.t, r.c]));
  const lastRow = rows[rows.length - 1];
  const changeSince = (n) => {
    const c = byT.get(lastRow.t - n * DAY);
    return c ? round((lastRow.c / c - 1) * 100, 1) : null;
  };
  // Forward 30-day outcome for every start day that has a candle 30 days later.
  const fwd = [];
  for (const r of rows) {
    const later = byT.get(r.t + 30 * DAY);
    if (later) fwd.push((later / r.c - 1) * 100);
  }
  const logs = [];
  for (let i = 1; i < rows.length; i++) if (rows[i].t - rows[i - 1].t === DAY) logs.push(Math.log(rows[i].c / rows[i - 1].c));
  const mean = logs.reduce((s, x) => s + x, 0) / (logs.length || 1);
  const sd = Math.sqrt(logs.reduce((s, x) => s + (x - mean) ** 2, 0) / Math.max(1, logs.length - 1));
  return {
    pool: pool.name,
    poolAddress: pool.address,
    days: Math.round((lastRow.t - rows[0].t) / DAY) + 1,
    candles: rows.length,
    firstDay: rows[0].t,
    lastDay: lastRow.t,
    change7d: changeSince(7),
    change30d: changeSince(30),
    change90d: changeSince(90),
    hold30: fwd.length ? {
      windows: fwd.length,
      median: round(median(fwd), 1),
      p10: round(quantile(fwd, 0.1), 1),
      worst: round(Math.min(...fwd), 1),
      best: round(Math.max(...fwd), 1),
      downOver25Pct: round((fwd.filter((x) => x <= -25).length / fwd.length) * 100, 0),
      upPct: round((fwd.filter((x) => x > 0).length / fwd.length) * 100, 0),
    } : null,
    dailyVolPct: round(sd * 100, 1),
    series: rows.slice(-120).map((r) => [r.t, r.c]),
  };
}

async function sellQuote(t, tokens) {
  const raw = toRaw(tokens, t.decimals);
  if (raw === '0') return { ok: false, error: 'amount rounds to zero' };
  const q = await jup.quote(t.mint, raw);
  if (!q.ok) return q;
  const outUsd = Number(q.outAmount) / 1e6; // USDC has 6 decimals; USDC ~ $1
  const { raw: _raw, ...rest } = q; // keep the raw quote out of API responses
  return { ...rest, tokens, outUsd, perToken: outUsd / tokens };
}

function flagsFor(r) {
  const f = [];
  const add = (level, text) => f.push({ level, text });
  const t = r.token;
  if (r.sellNow && r.sellNow.ok) {
    const h = r.sellNow.haircutPct;
    if (h >= 5) add('red', 'Selling all of it now loses ' + h.toFixed(1) + '% vs the quoted value.');
    else if (h >= 2) add('amber', 'Selling all of it now loses ' + h.toFixed(1) + '% vs the quoted value.');
    else add('green', 'Selling all of it now loses ' + Math.max(0, h).toFixed(1) + '%. Liquidity can absorb this size.');
  } else if (r.sellNow) add('red', 'No sell route found right now: ' + (r.sellNow.error || 'unknown') + '.');
  if (r.reference && r.reference.ok && Math.abs(r.reference.gapPct) >= 2)
    add('amber', 'Even a $' + REF_USD + ' sell gets a price ' + r.reference.gapPct.toFixed(1) + '% away from the CoinGecko price. Quoted value and sellable value disagree.');
  if (r.liquidity.pctOfVolume24 !== null) {
    if (r.liquidity.pctOfVolume24 >= 50) add('red', 'This payment is ' + r.liquidity.pctOfVolume24.toFixed(0) + '% of a full day of trading volume.');
    else if (r.liquidity.pctOfVolume24 >= 10) add('amber', 'This payment is ' + r.liquidity.pctOfVolume24.toFixed(0) + '% of a full day of trading volume.');
  }
  if (r.liquidity.pctOfReserve !== null && r.liquidity.pctOfReserve >= 5)
    add('red', 'This payment equals ' + r.liquidity.pctOfReserve.toFixed(1) + '% of all tracked DEX liquidity for the token.');
  const chain = r.chain;
  if (chain && chain.mintAuthority) add('red', 'Mint authority is still live onchain. More tokens can be created, which dilutes your payment.');
  if (chain && chain.freezeAuthority) add('red', 'Freeze authority is still live onchain. The issuer can freeze token accounts.');
  if (t.info && t.info.top10Pct !== null) {
    if (t.info.top10Pct >= 80) add('red', 'Top 10 wallets hold ' + t.info.top10Pct.toFixed(0) + '% of supply.');
    else if (t.info.top10Pct >= 50) add('amber', 'Top 10 wallets hold ' + t.info.top10Pct.toFixed(0) + '% of supply.');
  }
  const h = r.history;
  if (h && h.days < 31) add('amber', 'Only ' + h.days + ' day' + (h.days === 1 ? '' : 's') + ' of price history. Too new to judge.');
  if (h && h.hold30 && h.hold30.downOver25Pct >= 40)
    add('amber', 'In the last ' + h.days + ' days, holding for 30 days ended down 25% or more in ' + h.hold30.downOver25Pct + '% of cases.');
  return f;
}

// amountTokens OR usd (promised USD value converted at the CoinGecko price).
async function analyze({ mint, amountTokens, usd }) {
  const t = await tokenData(mint);
  if (!t.priceUsd) throw new Error('CoinGecko has no USD price for this token.');
  let tokens = amountTokens ? Number(amountTokens) : Number(usd) / t.priceUsd;
  if (!(tokens > 0)) throw new Error('Enter a token amount or a USD value.');
  const paperUsd = tokens * t.priceUsd;
  const deepest = t.pools.find((p) => p.side) || t.pools[0] || null;

  const [chain, hist] = await Promise.all([
    sol.getMint(mint).catch((e) => ({ error: e.message })),
    history(mint, historyPool(t)).catch((e) => ({ error: e.message })),
  ]);

  // Quote ladder (serialized inside jupiter.js): small reference trade, then 5%..100% of the payment.
  const refTokens = Math.min(tokens, REF_USD / t.priceUsd);
  const reference = await sellQuote(t, refTokens);
  if (reference.ok) reference.gapPct = round((1 - reference.perToken / t.priceUsd) * 100, 2);
  const fractions = [1, 0.5, 0.25, 0.1, 0.05];
  const ladder = [];
  for (const fr of fractions) {
    const q = await sellQuote(t, tokens * fr);
    const chunkPaper = paperUsd * fr;
    const row = { fraction: fr, chunkUsd: chunkPaper, ok: q.ok, error: q.error || null };
    if (q.ok) {
      row.outUsd = q.outUsd;
      row.haircutPct = round((1 - q.outUsd / chunkPaper) * 100, 2);
      row.impactVsRefPct = reference.ok ? round((1 - q.perToken / reference.perToken) * 100, 2) : null;
      row.jupImpactPct = round(q.priceImpactPct, 2);
      row.route = q.route;
    }
    ladder.push(row);
    if (fr === 1) var full = q;
  }
  const sellNow = full && full.ok
    ? { ok: true, outUsd: full.outUsd, haircutPct: round((1 - full.outUsd / paperUsd) * 100, 2), lossUsd: paperUsd - full.outUsd, route: full.route, hops: full.hops }
    : { ok: false, error: full ? full.error : 'no quote' };

  // Staged exit: biggest chunk whose size impact stays within the limit; at most 10% of 24h volume per day.
  let staged = null;
  const okRows = ladder.filter((r) => r.ok && r.impactVsRefPct !== null);
  if (okRows.length) {
    const within = okRows.filter((r) => r.impactVsRefPct <= SIZE_IMPACT_LIMIT);
    const pick = within.length ? within[0] : okRows[okRows.length - 1];
    const chunks = Math.round(1 / pick.fraction);
    const dailyCapUsd = (t.volume24Usd || 0) * DAILY_VOLUME_CAP;
    const perDay = dailyCapUsd > 0 ? Math.max(1, Math.floor(dailyCapUsd / pick.chunkUsd)) : 1;
    const netUsd = pick.outUsd * chunks;
    staged = {
      chunks,
      chunkUsd: pick.chunkUsd,
      chunkHaircutPct: pick.haircutPct,
      withinLimit: within.length > 0,
      chunkOverDailyCap: pick.chunkUsd > dailyCapUsd,
      perDay,
      days: Math.ceil(chunks / perDay),
      netUsd,
      haircutPct: round((1 - netUsd / paperUsd) * 100, 2),
      savedVsNowUsd: sellNow.ok ? netUsd - sellNow.outUsd : null,
      assumption: 'Assumes the price and pool depth recover between chunks. Price risk while you wait is shown under history.',
    };
  }

  const r = {
    at: Math.floor(Date.now() / 1000),
    token: t,
    input: { tokens, usd: usd ? Number(usd) : null },
    paperUsd,
    reference,
    ladder,
    sellNow,
    staged,
    chain,
    history: hist,
    liquidity: {
      totalReserveUsd: t.totalReserveUsd,
      volume24Usd: t.volume24Usd,
      pools: t.pools.length,
      pctOfReserve: t.totalReserveUsd ? round((paperUsd / t.totalReserveUsd) * 100, 2) : null,
      pctOfVolume24: t.volume24Usd ? round((paperUsd / t.volume24Usd) * 100, 2) : null,
      deepestPool: deepest,
    },
    sources: {
      coingecko: ['/onchain/networks/solana/tokens/{mint}', '/onchain/networks/solana/tokens/{mint}/pools', '/onchain/networks/solana/tokens/{mint}/info', '/onchain/networks/solana/pools/{pool}/ohlcv/day'],
      solana: ['getAccountInfo(mint) via ' + sol.RPC],
      jupiter: [jup.BASE + '/quote (read-only)'],
    },
  };
  r.flags = flagsFor(r);
  return r;
}

module.exports = { analyze, tokenData, history, historyPool, sellQuote, REF_USD, SIZE_IMPACT_LIMIT, DAILY_VOLUME_CAP };
