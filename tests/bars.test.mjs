import test from 'node:test';
import assert from 'node:assert/strict';
import { install, get } from './fake.mjs';

const run = async (opts, fn) => { const f = install(opts); try { return await fn(f); } finally { f.restore(); } };
const day = (t) => new Date(t * 1000).toISOString().slice(0, 10);

for (const [p, calls, step] of [['W', 2, (a, b) => (b - a) / 86400 === 7], ['M', 2, (a, b) => new Date(b * 1000).getUTCDate() === 1 && (b - a) / 86400 <= 31]]) {
  test(`${p}: 두 번 이어 받아도 빠지거나 겹치는 봉이 없다`, () => run({ listed: '20000103' }, async (f) => {
    const { status, data } = await get(`/bars?code=005930&period=${p}`);
    assert.equal(status, 200);
    assert.equal(f.calls.filter((c) => c.tr === 'FHKST03010100').length, calls);
    assert.equal(data.bars.length, 200);
    for (let i = 1; i < 200; i++) assert.ok(step(data.bars[i - 1].t, data.bars[i].t), day(data.bars[i].t));
  }));
}

test('Y: 상장한 해부터 올해까지, 날짜는 1월 1일', () => run({ listed: '20150105' }, async () => {
  const { data } = await get('/bars?code=005930&period=Y');
  assert.equal(day(data.bars[0].t), '2015-01-01');
  assert.equal(data.bars.length, new Date(Date.now() + 9 * 3600e3).getUTCFullYear() - 2015 + 1);
}));

test('새로 상장한 종목은 있는 만큼만', () => run({ listed: '20261102' }, async () => {
  const { status, data } = await get('/bars?code=005930&period=M');
  assert.equal(status, 200);
  assert.equal(day(data.bars[0].t), '2026-11-01');
}));

test('잘못된 주기 · 코드는 400, 한국투자 오류는 그대로 알림', async () => {
  await run({}, async () => {
    for (const q of ['code=005930&period=D', 'code=005930&period=constructor', 'code=a&period=W']) assert.equal((await get('/bars?' + q)).status, 400);
  });
  await run({ fail: ['FHKST03010100'] }, async () => {
    const { status, data } = await get('/bars?code=005930&period=W');
    assert.equal(status, 500);
    assert.match(data.error, /지원하지 않음/);
  });
});
