// Dev helper: find a recent plain token transfer (one sender, one recipient, one mint)
// to use as a demo input for the "Check a payment I got" tab. Read-only.
// Usage: node --env-file=.env scripts/find_example_tx.js <mint> [minDaysAgo]
const cg = require('../lib/coingecko');
const sol = require('../lib/solana');
const mint = process.argv[2];
const minDays = Number(process.argv[3] || 14);
const minUsd = Number(process.argv[4] || 300), maxUsd = Number(process.argv[5] || 30000);

(async () => {
  const th = await cg.cached('/onchain/networks/solana/tokens/' + mint + '/top_holders', 3600e3);
  const tok = await cg.cached('/onchain/networks/solana/tokens/' + mint, 60e3);
  const px = Number(tok.data.attributes.price_usd);
  const holders = th.data.attributes.holders.filter((h) => !h.label).slice(2, 20);
  const cutoff = Date.now() / 1000 - minDays * 86400;
  for (const h of holders) {
    let before;
    for (let page = 0; page < 3; page++) {
      const sigs = await sol.rpc('getSignaturesForAddress', [h.address, Object.assign({ limit: 100 }, before ? { before } : {})]);
      if (!sigs.length) break;
      before = sigs[sigs.length - 1].signature;
      for (const s of sigs.filter((x) => !x.err && x.blockTime && x.blockTime < cutoff).slice(0, 15)) {
        const tx = await sol.getTx(s.signature);
        if (!tx) continue;
        const d = sol.tokenDeltas(tx);
        const mints = new Set(d.map((x) => x.mint));
        const mine = d.filter((x) => x.mint === mint);
        if (mints.size === 1 && mine.length === 2 && mine.some((x) => x.ui > 0 && x.ui * px >= minUsd && x.ui * px <= maxUsd)) {
          const rec = mine.find((x) => x.ui > 0);
          console.log(JSON.stringify({ signature: s.signature, blockTime: s.blockTime, amount: rec.ui, recipient: rec.owner }));
          return;
        }
      }
    }
  }
  console.log('none found');
})().catch((e) => { console.error(e.message); process.exit(1); });
