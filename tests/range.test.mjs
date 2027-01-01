import test from 'node:test';
import assert from 'node:assert/strict';
import '../range.js';
const { expectedRange, nextWeekdays } = globalThis.StockRange;
// 하루 +1% · −1%(로그)를 번갈아 → 표준편차가 정확히 1%
const bars = (n) => Array.from({ length: n }, (_, i) => ({ t: i * 86400, c: i % 2 ? 10000 * Math.exp(0.01) : 10000 }));

test('변동 1%면 1일 뒤 범위는 ±1.28%, 20일 뒤는 √20배', () => {
  const r = expectedRange(bars(61), 10000, false);
  assert.ok(Math.abs(r.sigma - 0.01) < 1e-12);
  assert.equal(Math.round(r.at(1).hi), 10129);
  assert.equal(Math.round(r.at(1).lo), 9873);
  assert.ok(Math.abs(Math.log(r.at(20).hi / 10000) / Math.log(r.at(1).hi / 10000) - Math.sqrt(20)) < 1e-9);
});
test('일봉 61개부터 계산하고, 모자라거나 가격이 없으면 null', () => {
  assert.equal(expectedRange(bars(60), 10000, false), null);
  assert.equal(expectedRange(bars(61), 10000, true), null, '장중에는 끝난 봉만 셈');
  assert.equal(expectedRange(bars(61), 0, false), null);
});
test('장중에는 아직 끝나지 않은 봉이 변동 폭을 바꾸지 않는다', () => {
  const b = bars(62); b[61].c = 20000;
  assert.ok(Math.abs(expectedRange(b, 20000, true).sigma - 0.01) < 1e-12);
});
test('다음 평일: 금요일 뒤는 월요일', () => {
  const fri = Date.UTC(2027, 0, 1) / 1000;
  assert.deepEqual(nextWeekdays(fri, 2).map((t) => new Date(t * 1000).toISOString().slice(0, 10)), ['2027-01-04', '2027-01-05']);
});
