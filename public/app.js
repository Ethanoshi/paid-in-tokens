// Paid in Tokens front end. Talks only to this app's server; no keys here.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (x, d) => x == null || !isFinite(x) ? 'n/a' : '$' + Number(x).toLocaleString('en-US', { maximumFractionDigits: d == null ? (Math.abs(x) >= 100 ? 0 : 2) : d, minimumFractionDigits: 0 });
const big = (x) => x == null ? 'n/a' : x >= 1e9 ? '$' + (x / 1e9).toFixed(2) + 'B' : x >= 1e6 ? '$' + (x / 1e6).toFixed(1) + 'M' : x >= 1e5 ? '$' + (x / 1e3).toFixed(0) + 'K' : x >= 1e3 ? '$' + (x / 1e3).toFixed(1) + 'K' : usd(x);
const pct = (x, d) => x == null || !isFinite(x) ? 'n/a' : (x > 0 ? '+' : '') + Number(x).toFixed(d == null ? 1 : d) + '%';
const price = (x) => x == null ? 'n/a' : x >= 1 ? usd(x, 4) : '$' + Number(x).toPrecision(4);
const tokAmt = (x) => Number(x).toLocaleString('en-US', { maximumFractionDigits: x >= 100 ? 0 : 4 });
const short = (a) => a ? a.slice(0, 4) + '...' + a.slice(-4) : '';
const jstTime = (ts) => new Date((ts + 9 * 3600) * 1000).toISOString().replace('T', ' ').slice(0, 16) + ' JST';
const ATTR = '<a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">Data by CoinGecko API</a>';

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('on', t.id === 'tab-' + b.dataset.tab));
  if (b.dataset.tab === 'study') loadStudy();
}));

async function api(path) {
  const r = await fetch(path);
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || ('HTTP ' + r.status));
  return j;
}

function spark(series) {
  if (!series || series.length < 2) return '';
  const xs = series.map((p) => p[0]), ys = series.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const W = 520, H = 110;
  const pts = series.map((p) => (((p[0] - x0) / (x1 - x0 || 1)) * W).toFixed(1) + ',' + (H - ((p[1] - y0) / (y1 - y0 || 1)) * (H - 10) - 5).toFixed(1)).join(' ');
  const up = ys[ys.length - 1] >= ys[0];
  return '<svg class="spark" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none"><polyline fill="none" stroke="' + (up ? '#3fb950' : '#f85149') + '" stroke-width="2" points="' + pts + '"/></svg>' +
    '<div class="src">Daily close, ' + series.length + ' daily candles (days without trades have none), ' + jstTime(x0).slice(0, 10) + ' to ' + jstTime(x1).slice(0, 10) + '</div>';
}

function renderOffer(r) {
  const t = r.token, s = r.sellNow, st = r.staged, h = r.history || {}, c = r.chain || {}, L = r.liquidity;
  const head = '<div class="card"><div class="tokenhead">' + (t.image ? '<img src="' + esc(t.image) + '" alt="">' : '') +
    '<div><h2>' + esc(t.name) + ' <span class="muted">' + esc(t.symbol) + '</span></h2><div class="mono">' + esc(t.mint) + '</div></div></div>' +
    '<div class="muted">Price ' + price(t.priceUsd) + ' &middot; Market cap ' + big(t.marketCapUsd || t.fdvUsd) + ' &middot; DEX liquidity ' + big(L.totalReserveUsd) + ' &middot; 24h volume ' + big(L.volume24Usd) + ' &middot; checked ' + jstTime(r.at) + '</div></div>';

  const paper = '<div class="big"><div class="k">On paper</div><div class="v">' + usd(r.paperUsd) + '</div><div class="s">' + tokAmt(r.input.tokens) + ' ' + esc(t.symbol) + ' x CoinGecko price</div></div>';
  const now = s.ok
    ? '<div class="big"><div class="k">Sell all of it now</div><div class="v ' + (s.haircutPct >= 5 ? 'neg' : s.haircutPct >= 2 ? 'amb' : '') + '">' + usd(s.outUsd) + '</div><div class="s">' + pct(-s.haircutPct) + ' (' + usd(-s.lossUsd) + ') &middot; live Jupiter quote via ' + esc((s.route || []).slice(0, 3).join(', ')) + '</div></div>'
    : '<div class="big"><div class="k">Sell all of it now</div><div class="v neg">No route</div><div class="s">' + esc(s.error) + '</div></div>';
  const stg = st
    ? '<div class="big"><div class="k">Sell in stages</div><div class="v">' + usd(st.netUsd) + '</div><div class="s">' + st.chunks + ' x ' + usd(st.chunkUsd) + ' over ~' + st.days + ' day' + (st.days > 1 ? 's' : '') + ' &middot; ' + pct(-st.haircutPct) + (st.savedVsNowUsd > 1 ? ' &middot; ' + usd(st.savedVsNowUsd) + ' more than selling now' : '') + '<br>if price holds (see history)</div></div>'
    : '<div class="big"><div class="k">Sell in stages</div><div class="v">n/a</div><div class="s">No quotes</div></div>';
  const trio = '<div class="card"><div class="trio">' + paper + now + stg + '</div></div>';

  const flags = '<div class="card"><h3>What to know before you accept</h3><ul class="flags">' + r.flags.map((f) => '<li class="' + f.level + '">' + esc(f.text) + '</li>').join('') + '</ul></div>';

  const ladder = '<div class="card"><h3>Sell size vs what you get (live Jupiter quotes)</h3><table><tr><th>Chunk</th><th>Worth on paper</th><th>You get</th><th>Haircut</th><th>Route</th></tr>' +
    (r.reference && r.reference.ok ? '<tr class="muted"><td>Reference $50</td><td>' + usd(r.reference.tokens * t.priceUsd, 2) + '</td><td>' + usd(r.reference.outUsd, 2) + '</td><td>' + pct(-r.reference.gapPct, 2) + '</td><td>price check</td></tr>' : '') +
    r.ladder.map((l) => '<tr><td>' + Math.round(l.fraction * 100) + '% of offer</td><td>' + usd(l.chunkUsd) + '</td><td>' + (l.ok ? usd(l.outUsd) : '-') + '</td><td class="' + (l.haircutPct >= 5 ? 'neg' : l.haircutPct >= 2 ? 'amb' : '') + '">' + (l.ok ? pct(-l.haircutPct, 2) : esc(l.error)) + '</td><td class="src">' + esc((l.route || []).slice(0, 3).join(', ')) + '</td></tr>').join('') +
    '</table><p class="src">Staged plan: biggest chunk that sells within ' + 1 + '% of the $50 reference price, at most 10% of 24h volume per day. ' + (st ? esc(st.assumption) : '') + '</p></div>';

  const hold = h.hold30;
  const hist = '<div class="card"><h3>If you had held it (price history)</h3>' + (h.error ? '<p class="muted">' + esc(h.error) + '</p>' : spark(h.series) +
    '<div class="kv" style="margin-top:10px"><div>Last 7 / 30 / 90 days</div><div>' + pct(h.change7d) + ' / ' + pct(h.change30d) + ' / ' + pct(h.change90d) + '</div>' +
    (hold ? '<div>Held 30 days (' + hold.windows + ' start days)</div><div>median ' + pct(hold.median) + ', worst ' + pct(hold.worst) + ', best ' + pct(hold.best) + '</div><div>Ended down 25% or more</div><div>' + hold.downOver25Pct + '% of start days</div>' : '<div>Held 30 days</div><div>not enough history</div>') +
    '<div>Typical daily move</div><div>' + (h.dailyVolPct != null ? h.dailyVolPct + '%' : 'n/a') + '</div><div>Pool used</div><div>' + esc(h.pool || '') + ' (most traded, ' + (h.candles || 0) + ' candles over ' + (h.days || 0) + ' days)</div></div>') + '<p class="src">Past moves, not a forecast.</p></div>';

  const yesno = (v) => v ? '<span class="pill red">live</span>' : '<span class="pill green">revoked</span>';
  const onchain = '<div class="card"><h3>Onchain and holder checks</h3><div class="kv">' +
    '<div>Mint authority (Solana RPC)</div><div>' + (c.error ? 'n/a' : yesno(c.mintAuthority)) + (c.mintAuthority ? ' <span class="mono">' + short(c.mintAuthority) + '</span>' : '') + '</div>' +
    '<div>Freeze authority (Solana RPC)</div><div>' + (c.error ? 'n/a' : yesno(c.freezeAuthority)) + '</div>' +
    '<div>Token program</div><div>' + esc(c.program || 'n/a') + '</div>' +
    (t.info ? '<div>CoinGecko says</div><div>mint ' + esc(t.info.mintAuthority) + ', freeze ' + esc(t.info.freezeAuthority) + '</div><div>Holders</div><div>' + (t.info.holdersCount || 0).toLocaleString() + '</div><div>Top 10 wallets</div><div>' + (t.info.top10Pct != null ? t.info.top10Pct.toFixed(1) + '%' : 'n/a') + '</div><div>GeckoTerminal score</div><div>' + (t.info.gtScore != null ? t.info.gtScore : 'n/a') + '</div>' : '') +
    '<div>Offer vs 24h volume</div><div>' + (L.pctOfVolume24 != null ? L.pctOfVolume24.toFixed(1) + '%' : 'n/a') + '</div><div>Offer vs DEX liquidity</div><div>' + (L.pctOfReserve != null ? L.pctOfReserve.toFixed(2) + '%' : 'n/a') + '</div>' +
    '</div></div>';

  const pools = '<div class="card"><h3>Where it trades (top pools)</h3><table><tr><th>Pool</th><th>DEX</th><th>Liquidity</th><th>24h volume</th></tr>' +
    t.pools.slice(0, 6).map((p) => '<tr><td>' + esc(p.name) + '</td><td>' + esc(p.dex) + '</td><td>' + big(p.reserveUsd) + '</td><td>' + big(p.volume24Usd) + '</td></tr>').join('') +
    '</table><p class="src">' + t.pools.length + ' pools on page 1 of CoinGecko onchain pools.</p></div>';

  const src = '<div class="card src"><b>Sources</b><br>CoinGecko: ' + r.sources.coingecko.map(esc).join(', ') + '<br>Solana: ' + r.sources.solana.map(esc).join(', ') + '<br>Jupiter: ' + r.sources.jupiter.map(esc).join(', ') + '<br>' + ATTR + '</div>';
  const exec = st ? '<div class="card" id="exec"><h3>Execute on Solana: dry-run the first chunk</h3><p class="muted">Builds the real Jupiter swap transaction for chunk 1 (' + tokAmt(st.chunkUsd / t.priceUsd) + ' ' + esc(t.symbol) + ' to USDC) for a wallet that holds the token, then simulates it on Solana mainnet. Nothing is signed or sent.</p>' +
    '<div class="form row"><label class="grow">Wallet that holds ' + esc(t.symbol) + '<input id="dr-wallet" value="' + esc(window.__wallet || '') + '" placeholder="Wallet address" spellcheck="false"></label><button type="submit" id="dr-go">Simulate chunk 1</button></div><div id="dr-out"></div></div>' : '';
  $('#offer-out').innerHTML = head + trio + flags + exec + '<div class="grid2">' + hist + onchain + '</div>' + ladder + pools + src;
  if (st) $('#dr-go').addEventListener('click', () => dryRun(t, st.chunkUsd / t.priceUsd));
}

async function dryRun(t, tokens) {
  const w = $('#dr-wallet').value.trim();
  const out = $('#dr-out');
  $('#dr-go').disabled = true;
  out.innerHTML = '<p><span class="spin"></span>Quoting, building the swap transaction, simulating on Solana...</p>';
  try {
    const r = await api('/api/dryrun?mint=' + encodeURIComponent(t.mint) + '&wallet=' + encodeURIComponent(w) + '&tokens=' + tokens);
    out.innerHTML = '<div class="kv">' +
      '<div>Wallet holds</div><div>' + tokAmt(r.held) + ' ' + esc(r.symbol) + (r.enough ? '' : ' <span class="neg">(less than the chunk)</span>') + '</div>' +
      '<div>Jupiter quote</div><div>' + tokAmt(r.chunkTokens) + ' ' + esc(r.symbol) + ' &rarr; ' + usd(r.quotedOutUsd, 2) + ' USDC via ' + esc((r.route || []).join(', ')) + '</div>' +
      (r.txBytes ? '<div>Transaction built</div><div>' + r.txBytes + ' bytes, unsigned</div>' : '') +
      (r.simulatedAtSlot ? '<div>Simulated on mainnet</div><div>slot ' + r.simulatedAtSlot + ': <b class="' + (r.ok ? 'pos' : 'neg') + '">' + (r.ok ? 'success' : 'failed ' + esc(r.simError || '')) + '</b>' + (r.unitsConsumed ? ', ' + r.unitsConsumed.toLocaleString() + ' compute units' : '') + '</div>' : '') +
      (r.simulatedOutUsd != null ? '<div>USDC the wallet would receive</div><div><b>' + usd(r.simulatedOutUsd, 2) + '</b> (quote ' + usd(r.quotedOutUsd, 2) + ', diff ' + pct(r.simVsQuotePct, 3) + ')</div>' : '') +
      (r.error ? '<div>Error</div><div class="neg">' + esc(r.error) + '</div>' : '') +
      '</div><p class="src">Solana simulateTransaction with sigVerify off and a fresh blockhash. No signature, no broadcast, no funds moved.</p>';
  } catch (e) { out.innerHTML = '<p class="neg">' + esc(e.message) + '</p>'; }
  finally { $('#dr-go').disabled = false; }
}

async function checkOffer(mint, amount, unit) {
  const btn = $('#go');
  btn.disabled = true;
  $('#offer-out').innerHTML = '<div class="card"><span class="spin"></span>Reading CoinGecko pools and history, the mint account on Solana, then asking Jupiter for live sell quotes at 6 sizes...</div>';
  try {
    const q = '/api/payout?mint=' + encodeURIComponent(mint) + '&' + (unit === 'usd' ? 'usd=' : 'amount=') + encodeURIComponent(amount);
    renderOffer(await api(q));
  } catch (e) {
    $('#offer-out').innerHTML = '<div class="card neg">' + esc(e.message) + '</div>';
  } finally { btn.disabled = false; }
}

$('#offer-form').addEventListener('submit', (e) => { e.preventDefault(); checkOffer($('#mint').value.trim(), $('#amount').value.trim(), $('#unit').value); });

function renderReceipt(r) {
  const th = r.then, n = r.now, s = r.sellNow;
  const head = '<div class="card"><div class="tokenhead">' + (r.token.image ? '<img src="' + esc(r.token.image) + '" alt="">' : '') +
    '<div><h2>Received ' + tokAmt(r.amount) + ' ' + esc(r.token.symbol) + '</h2><div class="muted">' + esc(r.blockTimeJst) + ' &middot; slot ' + r.slot + ' &middot; to <span class="mono">' + short(r.recipient) + '</span>' + (r.sender ? ' from <span class="mono">' + short(r.sender) + '</span>' : '') + ' &middot; <a href="' + esc(r.explorer) + '" target="_blank" rel="noopener">view on Solscan</a></div></div></div></div>';
  const a = '<div class="big"><div class="k">Worth when it landed</div><div class="v">' + (th ? usd(th.valueUsd) : 'n/a') + '</div><div class="s">' + (th ? price(th.priceUsd) + ' (' + esc(th.timeframe) + ' candle ' + esc(th.candleJst) + ')' : 'no candle found') + '</div></div>';
  const b = '<div class="big"><div class="k">Worth on paper today</div><div class="v ' + (n.changePct < 0 ? 'neg' : 'pos') + '">' + usd(n.paperUsd) + '</div><div class="s">' + pct(n.changePct) + ' since payment &middot; ' + price(n.priceUsd) + '</div></div>';
  const c = '<div class="big"><div class="k">Sellable right now</div><div class="v">' + (s.outUsd != null ? usd(s.outUsd) : 'No route') + '</div><div class="s">' + (s.outUsd != null ? pct(-s.haircutPct) + ' vs paper &middot; ' + pct(s.vsThenPct) + ' vs when paid' : esc(s.error)) + '</div></div>';
  const src = '<div class="card src"><b>Sources</b><br>Solana: ' + r.sources.solana.map(esc).join(', ') + '<br>CoinGecko: ' + r.sources.coingecko.map(esc).join(', ') + '<br>Jupiter: ' + r.sources.jupiter.map(esc).join(', ') + '<br>' + ATTR + '</div>';
  const plan = '<div class="card"><button type="button" id="plan" class="chip" style="font-size:14px;padding:8px 14px">Plan the exit for this payment &rarr;</button></div>';
  $('#receipt-out').innerHTML = head + '<div class="card"><div class="trio">' + a + b + c + '</div></div>' + plan + src;
  $('#plan').addEventListener('click', () => {
    window.__wallet = r.recipient;
    $('#mint').value = r.token.mint; $('#unit').value = 'tokens'; $('#amount').value = String(r.amount);
    document.querySelector('.tabs button[data-tab=offer]').click();
    checkOffer(r.token.mint, String(r.amount), 'tokens');
  });
}

$('#receipt-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#receipt-out').innerHTML = '<div class="card"><span class="spin"></span>Reading the transaction from Solana, pricing it at the minute it landed...</div>';
  try {
    const o = $('#owner').value.trim();
    renderReceipt(await api('/api/receipt?sig=' + encodeURIComponent($('#sig').value.trim()) + (o ? '&owner=' + encodeURIComponent(o) : '')));
  } catch (err) { $('#receipt-out').innerHTML = '<div class="card neg">' + esc(err.message) + '</div>'; }
});

let studyLoaded = null;
async function loadStudy() {
  if (studyLoaded) return studyLoaded;
  studyLoaded = api('/api/study').then((d) => {
    const s = d.summary;
    const bands = s.bands.map((b) => '<tr><td>' + esc(b.label) + '</td><td>' + b.tokens + '</td><td>' + (b.median10kHaircut != null ? b.median10kHaircut.toFixed(2) + '%' : 'n/a') + '</td><td>' + b.over5 + '</td><td>' + b.noRoute + '</td></tr>').join('');
    const rows = d.rows.filter((r) => r.sells).sort((a, b) => (b.sells[10000].haircutPct ?? 999) - (a.sells[10000].haircutPct ?? 999)).map((r) =>
      '<tr><td><a href="#" data-mint="' + esc(r.mint) + '">' + esc(r.symbol) + '</a></td><td>' + big(r.marketCapUsd) + '</td><td>' + big(r.totalReserveUsd) + '</td><td>' + big(r.volume24Usd) + '</td><td>' + (r.sells[1000].haircutPct != null ? r.sells[1000].haircutPct.toFixed(2) + '%' : 'no route') + '</td><td class="' + (r.sells[10000].haircutPct >= 5 || r.sells[10000].error ? 'neg' : '') + '">' + (r.sells[10000].haircutPct != null ? r.sells[10000].haircutPct.toFixed(2) + '%' : 'no route') + '</td><td>' + (r.top10Pct != null ? r.top10Pct.toFixed(0) + '%' : 'n/a') + '</td><td>' + pct(r.change30d) + '</td></tr>').join('');
    $('#study-out').innerHTML =
      '<div class="card"><h3>What would a $10,000 token payment really be worth?</h3><p class="muted">' + s.analyzed + ' Solana-native tokens with a $2M to $200M market cap, sampled from CoinGecko\'s Solana ecosystem category. Run ' + esc(d.startedJst) + '. ' + esc(d.method) + '</p>' +
      '<div class="trio"><div class="big"><div class="k">Median haircut, $10K payment</div><div class="v">' + s.median10kHaircut + '%</div><div class="s">$1K payment: ' + s.median1kHaircut + '%</div></div>' +
      '<div class="big"><div class="k">Lose 5% or more selling $10K</div><div class="v neg">' + s.over5pct10k + ' of ' + s.analyzed + '</div><div class="s">10% or more: ' + s.over10pct10k + ' &middot; no full route: ' + s.noRoute10k + '</div></div>' +
      '<div class="big"><div class="k">Market cap vs DEX liquidity</div><div class="v">' + s.medianMcapToLiquidity + 'x</div><div class="s">median &middot; down over 30 days: ' + s.down30d + ' of ' + s.with30dChange + '</div></div></div></div>' +
      '<div class="card"><h3>By market cap</h3><table><tr><th>Band</th><th>Tokens</th><th>Median $10K haircut</th><th>5%+ haircut</th><th>No full route</th></tr>' + bands + '</table></div>' +
      '<div class="card"><h3>Every token (click to check an offer)</h3><table><tr><th>Token</th><th>Market cap</th><th>DEX liquidity</th><th>24h volume</th><th>$1K haircut</th><th>$10K haircut</th><th>Top 10</th><th>30d</th></tr>' + rows + '</table><p class="src">' + ATTR + ' &middot; quotes: Jupiter &middot; authorities: Solana RPC</p></div>';
    $('#study-out').querySelectorAll('a[data-mint]').forEach((a) => a.addEventListener('click', (e) => {
      e.preventDefault(); $('#mint').value = a.dataset.mint; $('#unit').value = 'usd'; $('#amount').value = '10000';
      document.querySelector('.tabs button[data-tab=offer]').click(); checkOffer(a.dataset.mint, '10000', 'usd');
    }));
    // example chips for the offer tab
    return d;
  }).catch((e) => { $('#study-out').innerHTML = '<div class="card muted">' + esc(e.message) + '</div>'; studyLoaded = null; });
  return studyLoaded;
}

// Example chips: one deep, one mid, one thin token from the study (if it exists).
api('/api/study').then((d) => {
  const ok = d.rows.filter((r) => r.sells && r.sells[10000] && r.sells[10000].haircutPct != null).sort((a, b) => a.sells[10000].haircutPct - b.sells[10000].haircutPct);
  if (!ok.length) return;
  const picks = [ok[0], ok[Math.floor(ok.length / 2)], ok[ok.length - 1]];
  $('#examples').innerHTML = '<span class="muted" style="font-size:12px;margin-right:4px">Try:</span>' + picks.map((r) => '<button type="button" class="chip" data-mint="' + esc(r.mint) + '">' + esc(r.symbol) + '</button>').join('');
  $('#examples').querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => { $('#mint').value = c.dataset.mint; }));
}).catch(() => {});
