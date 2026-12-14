// Paid in Tokens: local server. Keys stay here; the browser only sees results.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');
const cg = require('./lib/coingecko');
const jup = require('./lib/jupiter');
const payout = require('./lib/payout');
const receipt = require('./lib/receipt');
const execute = require('./lib/execute');
const { isAddress, isSignature } = require('./lib/util');

const PORT = Number(process.env.PORT || 3210);
const PUB = path.join(__dirname, 'public');
const STUDY = path.join(__dirname, 'data', 'study.json');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json' };

function send(res, code, obj) {
  res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function log(...a) { console.log(new Date().toISOString(), ...a); }

const server = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  try {
    if (u.pathname === '/api/health') return send(res, 200, { ok: true, coingeckoKey: cg.HAS_KEY, calls: { coingecko: cg.stats().calls, jupiter: jup.stats().calls } });
    if (u.pathname === '/api/payout') {
      const mint = (u.searchParams.get('mint') || '').trim();
      if (!isAddress(mint)) return send(res, 400, { error: 'Paste a Solana token mint address.' });
      const amount = u.searchParams.get('amount');
      const usd = u.searchParams.get('usd');
      const t0 = Date.now();
      const r = await payout.analyze({ mint, amountTokens: amount ? Number(amount) : null, usd: usd ? Number(usd) : null });
      log('payout', r.token.symbol, Math.round(r.paperUsd), 'ms=' + (Date.now() - t0));
      return send(res, 200, r);
    }
    if (u.pathname === '/api/receipt') {
      const sig = (u.searchParams.get('sig') || '').trim();
      const owner = (u.searchParams.get('owner') || '').trim() || null;
      if (!isSignature(sig)) return send(res, 400, { error: 'Paste a Solana transaction signature.' });
      if (owner && !isAddress(owner)) return send(res, 400, { error: 'Wallet address looks wrong.' });
      const r = await receipt.check({ signature: sig, owner });
      log('receipt', r.token.symbol, r.amount);
      return send(res, 200, r);
    }
    if (u.pathname === '/api/dryrun') {
      const mint = (u.searchParams.get('mint') || '').trim();
      const wallet = (u.searchParams.get('wallet') || '').trim();
      const tokens = Number(u.searchParams.get('tokens'));
      if (!isAddress(mint) || !isAddress(wallet)) return send(res, 400, { error: 'Need a token mint and a wallet address.' });
      if (!(tokens > 0)) return send(res, 400, { error: 'Need a token amount.' });
      const t = await payout.tokenData(mint);
      const r = await execute.dryRun({ mint, wallet, tokens, decimals: t.decimals });
      log('dryrun', t.symbol, tokens, 'ok=' + r.ok, 'sim=' + r.simulatedOutUsd, 'quote=' + r.quotedOutUsd);
      return send(res, 200, { ...r, symbol: t.symbol });
    }
    if (u.pathname === '/api/study') {
      if (!fs.existsSync(STUDY)) return send(res, 404, { error: 'No study yet. Run: npm run study' });
      return send(res, 200, JSON.parse(fs.readFileSync(STUDY, 'utf8')));
    }
    // static
    let p = u.pathname === '/' ? '/index.html' : u.pathname;
    const file = path.normalize(path.join(PUB, p));
    if (!file.startsWith(PUB) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  } catch (e) {
    log('error', u.pathname, e.message);
    send(res, e.status === 404 ? 404 : 500, { error: e.status === 404 ? 'CoinGecko does not track this token on Solana.' : e.message });
  }
});

server.listen(PORT, () => log('Paid in Tokens on http://localhost:' + PORT, 'coingeckoKey=' + (cg.HAS_KEY ? 'set' : 'missing')));
