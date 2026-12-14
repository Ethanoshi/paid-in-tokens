// Server-side CoinGecko client: one paced queue + disk cache.
// The API key is read from the environment and never sent to the browser or logged.
const fs = require('fs');
const path = require('path');

const KEY = (process.env.COINGECKO_API_KEY || '').trim();
const HAS_KEY = KEY.length > 0;
const BASE = 'https://pro-api.coingecko.com/api/v3';
const MIN_GAP_MS = Number(process.env.CG_MIN_GAP_MS || 150);
const CACHE_DIR = path.join(__dirname, '..', 'data', 'cache');
fs.mkdirSync(CACHE_DIR, { recursive: true });

let last = 0;
let chain = Promise.resolve();
let calls = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function cacheFile(key) {
  return path.join(CACHE_DIR, 'cg_' + key.replace(/[^a-z0-9._-]+/gi, '_').slice(0, 180) + '.json');
}
function readCache(key, ttlMs) {
  try {
    const f = cacheFile(key);
    const st = fs.statSync(f);
    return { fresh: Date.now() - st.mtimeMs < ttlMs, data: JSON.parse(fs.readFileSync(f, 'utf8')), at: st.mtimeMs };
  } catch { return null; }
}

async function rawGet(p) {
  if (!HAS_KEY) throw new Error('COINGECKO_API_KEY is not set (see .env.example). Onchain endpoints need a key.');
  for (let attempt = 0; attempt < 4; attempt++) {
    const wait = last + MIN_GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    let res;
    try {
      res = await fetch(BASE + p, { headers: { accept: 'application/json', 'x-cg-pro-api-key': KEY, 'user-agent': 'paid-in-tokens/1.0' } });
    } catch (e) { await sleep(2000); continue; }
    calls++;
    if (res.status === 429) { await sleep(15000); continue; }
    if (!res.ok) {
      const body = await res.text();
      const err = new Error('CoinGecko ' + res.status + ' on ' + p.split('?')[0] + ': ' + body.slice(0, 160));
      err.status = res.status;
      throw err;
    }
    return res.json();
  }
  throw new Error('CoinGecko: too many retries on ' + p.split('?')[0]);
}

function get(p) {
  const run = chain.then(() => rawGet(p));
  chain = run.catch(() => {});
  return run;
}

// Fresh cache, else fetch; on error fall back to stale cache.
async function cached(p, ttlMs) {
  const c = readCache(p, ttlMs);
  if (c && c.fresh) return c.data;
  try {
    const data = await get(p);
    fs.writeFileSync(cacheFile(p), JSON.stringify(data));
    return data;
  } catch (e) {
    if (c && e.status !== 404) return c.data;
    throw e;
  }
}

module.exports = { get, cached, HAS_KEY, BASE, stats: () => ({ calls }) };
