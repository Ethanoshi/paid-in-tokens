// Study: what would a $1,000 and a $10,000 token payment really be worth, across a sample of
// mid and small-cap Solana tokens tracked by CoinGecko? Writes data/study.json.
// Usage: npm run study   (env: STUDY_MAX=60, STUDY_MIN_MCAP=2e6, STUDY_MAX_MCAP=2e8)
const fs = require('fs');
const path = require('path');
const cg = require('../lib/coingecko');
const jup = require('../lib/jupiter');
const sol = require('../lib/solana');
const { tokenData, history, historyPool, sellQuote } = require('../lib/payout');
const { median, round, jst } = require('../lib/util');

const MIN = Number(process.env.STUDY_MIN_MCAP || 2e6);
const MAX = Number(process.env.STUDY_MAX_MCAP || 2e8);
const LIMIT = Number(process.env.STUDY_MAX || 60);
const SIZES = [1000, 10000];
const OUT = path.join(__dirname, '..', 'data', 'study.json');
const EXCLUDE = /usd|eur|wrapped|bridged|staked|xstock|tokenized|ondo|gold|silver|\bwbtc\b|\bweth\b/i;

async function main() {
  const started = Math.floor(Date.now() / 1000);
  console.log('study start', jst(started));
  const list = await cg.cached('/coins/list?include_platform=true', 86400e3);
  // Solana-native only: tokens whose only contract on CoinGecko is on Solana. Multi-chain tokens
  // (bridged copies) usually have their real liquidity elsewhere, which would distort a Solana exit study.
  const solanaOnly = (c) => c.platforms && c.platforms.solana && Object.entries(c.platforms).filter(([k, v]) => k && v).length === 1;
  const mintOf = new Map(list.filter(solanaOnly).map((c) => [c.id, c.platforms.solana]));
  let markets = [];
  for (let page = 1; page <= 4; page++) {
    const m = await cg.cached('/coins/markets?vs_currency=usd&category=solana-ecosystem&order=market_cap_desc&per_page=250&page=' + page, 3600e3);
    markets = markets.concat(m);
    if (m.length < 250) break;
  }
  const universe = markets.filter((c) => c.market_cap >= MIN && c.market_cap <= MAX);
  const picked = universe.filter((c) => mintOf.has(c.id) && c.current_price < 20 && !(c.current_price > 0.95 && c.current_price < 1.05) &&
    !EXCLUDE.test(c.name + ' ' + c.symbol));
  // Even spread across market cap: sort by mcap and sample evenly.
  picked.sort((a, b) => b.market_cap - a.market_cap);
  const step = Math.max(1, picked.length / LIMIT);
  const sample = [];
  for (let i = 0; i < picked.length && sample.length < LIMIT; i += step) sample.push(picked[Math.floor(i)]);
  console.log('solana-ecosystem coins:', markets.length, 'in mcap band:', universe.length, 'eligible:', picked.length, 'sampled:', sample.length);

  const rows = [];
  for (const c of sample) {
    const mint = mintOf.get(c.id);
    const row = { id: c.id, symbol: c.symbol.toUpperCase(), name: c.name, mint, marketCapUsd: c.market_cap };
    try {
      const t = await tokenData(mint);
      row.priceUsd = t.priceUsd;
      row.totalReserveUsd = t.totalReserveUsd;
      row.volume24Usd = t.volume24Usd;
      row.pools = t.pools.length;
      row.top10Pct = t.info ? t.info.top10Pct : null;
      row.mcapToLiquidity = t.totalReserveUsd ? round(c.market_cap / t.totalReserveUsd, 0) : null;
      const h = await history(mint, historyPool(t)).catch(() => null);
      row.historyDays = h ? h.days : null;
      row.change30d = h ? h.change30d : null;
      row.hold30Median = h && h.hold30 ? h.hold30.median : null;
      row.hold30DownOver25 = h && h.hold30 ? h.hold30.downOver25Pct : null;
      const m = await sol.getMint(mint).catch(() => null);
      row.mintAuthority = m ? !!m.mintAuthority : null;
      row.freezeAuthority = m ? !!m.freezeAuthority : null;
      row.program = m ? m.program : null;
      row.sells = {};
      if (!t.priceUsd) {
        // CoinGecko lists a market cap, but no Solana pool gives a usable onchain price: nothing to sell into.
        for (const usd of SIZES) row.sells[usd] = { error: 'No onchain USD price (no usable Solana pool)' };
      } else for (const usd of SIZES) {
        const q = await sellQuote(t, usd / t.priceUsd);
        row.sells[usd] = q.ok ? { outUsd: round(q.outUsd, 2), haircutPct: round((1 - q.outUsd / usd) * 100, 2), route: q.route } : { error: q.error };
      }
      console.log(row.symbol.padEnd(10), ('$' + Math.round(c.market_cap / 1e6) + 'M').padStart(6),
        '1k:', row.sells[1000].haircutPct ?? row.sells[1000].error, ' 10k:', row.sells[10000].haircutPct ?? row.sells[10000].error);
    } catch (e) {
      row.error = e.message;
      console.log(row.symbol, 'ERROR', e.message);
    }
    rows.push(row);
  }

  const ok = rows.filter((r) => r.sells && r.sells[10000]);
  const h10 = ok.map((r) => r.sells[10000].haircutPct).filter((x) => x !== undefined && x !== null);
  const h1 = ok.map((r) => r.sells[1000].haircutPct).filter((x) => x !== undefined && x !== null);
  const noRoute10 = ok.filter((r) => r.sells[10000].error).length;
  const bands = [[2e6, 1e7, '$2M-$10M'], [1e7, 5e7, '$10M-$50M'], [5e7, 2e8, '$50M-$200M']].map(([lo, hi, label]) => {
    const b = ok.filter((r) => r.marketCapUsd >= lo && r.marketCapUsd < hi);
    const hs = b.map((r) => r.sells[10000].haircutPct).filter((x) => x !== undefined && x !== null);
    return { label, tokens: b.length, median10kHaircut: round(median(hs), 2), over5: hs.filter((x) => x >= 5).length, noRoute: b.filter((r) => r.sells[10000].error).length };
  });
  const summary = {
    tokens: rows.length,
    analyzed: ok.length,
    errors: rows.filter((r) => r.error).length,
    median1kHaircut: round(median(h1), 2),
    median10kHaircut: round(median(h10), 2),
    over2pct10k: h10.filter((x) => x >= 2).length,
    over5pct10k: h10.filter((x) => x >= 5).length,
    over10pct10k: h10.filter((x) => x >= 10).length,
    noRoute10k: noRoute10,
    medianMcapToLiquidity: round(median(ok.map((r) => r.mcapToLiquidity)), 0),
    mintAuthorityLive: ok.filter((r) => r.mintAuthority).length,
    freezeAuthorityLive: ok.filter((r) => r.freezeAuthority).length,
    medianHold30: round(median(ok.map((r) => r.hold30Median)), 1),
    down30d: ok.filter((r) => r.change30d !== null && r.change30d < 0).length,
    with30dChange: ok.filter((r) => r.change30d !== null).length,
    bands,
  };
  const finished = Math.floor(Date.now() / 1000);
  const out = {
    startedAt: started, finishedAt: finished, startedJst: jst(started), finishedJst: jst(finished),
    universe: { category: 'solana-ecosystem', filter: 'Solana-native only (single platform), excludes stablecoins, wrapped/bridged/staked assets, tokenized stocks and anything priced >= $20', coins: markets.length, mcapBand: [MIN, MAX], inBand: universe.length, eligible: picked.length },
    method: 'Payment sizes $1,000 and $10,000 converted to tokens at the CoinGecko onchain price, then quoted as a sell to USDC on Jupiter (read-only quote, 0.5% slippage setting). Haircut = 1 - USDC out / payment value.',
    calls: { coingecko: cg.stats().calls, jupiter: jup.stats().calls },
    summary, rows,
  };
  fs.writeFileSync(OUT, JSON.stringify(out, null, 1));
  console.log('SUMMARY', JSON.stringify(summary));
  console.log('study done', jst(finished));
}
main().catch((e) => { console.error(e); process.exit(1); });
