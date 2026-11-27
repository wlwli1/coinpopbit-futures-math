import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  isolatedLiquidationPrice,
  breakevenPrice,
  roundTripFee,
  positionSizeByRisk,
  averageEntryPrice,
  riskRewardRatio,
} from '../src/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const vectorsPath = path.resolve(HERE, '../../../tests/vectors.json');
const vectors = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));
const TOL = vectors.tolerance ?? 1e-9;

let passed = 0;

function assertClose(actual, expected, label) {
  if (typeof expected === 'number') {
    assert.equal(typeof actual, 'number', `${label}: expected number, got ${typeof actual}`);
    assert.ok(
      Math.abs(actual - expected) <= TOL * Math.max(1, Math.abs(expected)),
      `${label}: actual=${actual} vs expected=${expected} (tol=${TOL})`
    );
  } else {
    assert.deepEqual(actual, expected, `${label}: actual=${actual} vs expected=${expected}`);
  }
}

function runSuite(suiteName, fn, cases, invoke) {
  for (const tc of cases) {
    const label = `${suiteName} :: ${tc.name}`;
    if (tc.expectError) {
      assert.throws(() => invoke(fn, tc), RangeError, `${label}: expected RangeError`);
    } else {
      const out = invoke(fn, tc);
      assert.equal(out.estimate, true, `${label}: estimate flag must be true`);
      for (const [k, v] of Object.entries(tc.expected)) {
        assertClose(out[k], v, `${label}.${k}`);
      }
    }
    passed++;
  }
}

runSuite('isolatedLiquidationPrice', isolatedLiquidationPrice, vectors.isolatedLiquidationPrice, (fn, tc) => fn(tc.input));
runSuite('breakevenPrice', breakevenPrice, vectors.breakevenPrice, (fn, tc) => fn(tc.input));
runSuite('roundTripFee', roundTripFee, vectors.roundTripFee, (fn, tc) => fn(tc.input));
runSuite('positionSizeByRisk', positionSizeByRisk, vectors.positionSizeByRisk, (fn, tc) => fn(tc.input));
runSuite('averageEntryPrice', averageEntryPrice, vectors.averageEntryPrice, (fn, tc) => fn(tc.buys, tc.options));
runSuite('riskRewardRatio', riskRewardRatio, vectors.riskRewardRatio, (fn, tc) => fn(tc.input));

console.log(`PASS: ${passed}/${passed} JS test vectors passed (tol=${TOL})`);
