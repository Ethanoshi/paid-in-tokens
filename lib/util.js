const B58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const isAddress = (s) => typeof s === 'string' && B58.test(s);
const isSignature = (s) => typeof s === 'string' && /^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(s);

// Decimal token amount (number or string) -> raw integer string, without float overflow.
function toRaw(amount, decimals) {
  let s;
  if (typeof amount === 'number') {
    if (!Number.isFinite(amount) || amount < 0) throw new Error('bad amount');
    // toFixed() switches to exponent form at 1e21, so build the integer part with BigInt.
    const ip = Math.floor(amount);
    const frac = (amount - ip).toFixed(Math.min(decimals, 12)).slice(2);
    s = BigInt(ip).toString() + (frac ? '.' + frac : '');
  } else s = String(amount).trim();
  if (!/^\d*\.?\d*$/.test(s) || s === '' || s === '.') throw new Error('bad amount');
  let [i, f = ''] = s.split('.');
  f = (f + '0'.repeat(decimals)).slice(0, decimals);
  const raw = BigInt((i || '0') + f);
  return raw.toString();
}

function median(xs) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
function quantile(xs, q) {
  const a = xs.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  if (!a.length) return null;
  const pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
  return a[lo] + (a[hi] - a[lo]) * (pos - lo);
}
const num = (x) => (x === null || x === undefined || x === '' ? null : Number(x));
const round = (x, d = 2) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 10 ** d) / 10 ** d);

function jst(tsSec) {
  const d = new Date((tsSec + 9 * 3600) * 1000);
  return d.toISOString().replace('T', ' ').slice(0, 16) + ' JST';
}

module.exports = { isAddress, isSignature, toRaw, median, quantile, num, round, jst };
