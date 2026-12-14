// Offline checks for the math helpers (no network).
const assert = require('assert');
const { toRaw, median, quantile, isAddress, isSignature } = require('../lib/util');
assert.strictEqual(toRaw('1.5', 6), '1500000');
assert.strictEqual(toRaw('5302000000.123456', 5), '530200000012345');
assert.strictEqual(toRaw(0.000001, 6), '1');
assert.strictEqual(toRaw('12', 0), '12');
assert.strictEqual(toRaw(2.5e21, 6), '2500000000000000000000000000');
assert.strictEqual(toRaw(1.25, 2), '125');
assert.strictEqual(median([3, 1, 2]), 2);
assert.strictEqual(median([4, 1, 2, 3]), 2.5);
assert.strictEqual(quantile([0, 10], 0.1), 1);
assert.ok(isAddress('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'));
assert.ok(!isAddress('0xabc'));
assert.ok(!isSignature('DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263'));
console.log('selftest ok');
