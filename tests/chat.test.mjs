import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { install, post, GOOD } from './fake.mjs';

const A = { code: '005930', name: '종목A', market: 'KOSPI', owned: true, corp: '00126380' };
const B = { code: '000660', name: '종목B', market: 'KOSDAQ', corp: '00164779' };
const run = async (opts, fn) => { const f = install(opts); try { return await fn(f); } finally { f.restore(); } };

test('종목 질문: 자료를 모아 답과 근거 카드를 돌려준다', () => run({ answers: [GOOD], jumps: { '005930': 6 } }, async (f) => {
  const { status, data } = await post('/chat', { question: '실적 어때?', stocks: [A] });
  assert.equal(status, 200);
  assert.deepEqual(data.next, ['부채는 어때?', '외국인은 사고 있어?', '목표주가는 얼마야?']);
  assert.ok(!data.text.includes('이어서 물어보기'));
  assert.ok(data.text.includes('투자 판단과 책임은 본인에게'));
  assert.deepEqual(data.warnings, []);
  assert.equal(data.retries, 0);
  assert.ok(data.sources.every((s) => s.ok));
  const c = data.cards[0];
  assert.equal(c.news.length, 1, '같은 제목은 한 번만');
  assert.equal(c.closes.length, 60);
  assert.deepEqual(c.income.at(-1), { ym: '202609', sales: 16000, op: 2400, net: 2400 });
  // 4분기 = 사업보고서 1년치 − 3분기 누적
  assert.deepEqual(c.income.find((r) => r.ym === '202512'), { ym: '202512', sales: 13000, op: 1200, net: 1200 });
  assert.equal(c.ratio.debt, 50);
  assert.equal(c.ratio.roe, 12); // (1200+1500+2100+2400) ÷ 60000
  assert.equal(c.filings[0].no, '20261114000001');
  assert.deepEqual(c.opinion, { rows: c.opinion.rows, firms: 2, avg: 12000, hi: 13000, lo: 11000 });
  assert.match(data.sent, /매출 1\.6조원 · 영업이익 2,400억원/);
  assert.match(data.sent, /1년 전 같은 분기 대비\): 매출 \+33\.3%/);
  assert.ok(f.calls.length < 50);
}));

test('자료에 없는 금액을 쓰면 한 번 다시 묻고, 그래도 남으면 경고', () => run({ answers: [GOOD.replace('2,400억원', '77,777원')] }, async () => {
  const { data } = await post('/chat', { question: '실적', stocks: [A] });
  assert.equal(data.retries, 1);
  assert.match(data.warnings.join(), /77,777원/);
}));

test('일부 자료가 실패해도 나머지로 답하고 이유를 남긴다', () => run({ answers: [GOOD], fail: ['FHKST01011800', 'FHKST663300C0'] }, async () => {
  const { status, data } = await post('/chat', { question: '실적', stocks: [A] });
  assert.equal(status, 200);
  assert.deepEqual(data.sources.filter((s) => !s.ok).map((s) => s.label), ['증권사 의견', '뉴스·공시 제목']);
}));

test('DART가 끊겨도 답하고, 인증키는 어디에도 나오지 않는다', () => run({ answers: [GOOD.replace('2,400억원', '없음')], dartDown: true }, async () => {
  const { status, data } = await post('/chat', { question: '실적', stocks: [A] });
  assert.equal(status, 200);
  assert.ok(data.sources.some((s) => !s.ok && s.note === 'DART 연결 실패'));
  assert.ok(!JSON.stringify(data).includes('dart-secret'));
}));

test('종목 비교는 최대 3개, ETF는 실적을 묻지 않음, 호출 50회 안', () => run({ answers: [GOOD] }, async (f) => {
  const { data } = await post('/chat', { question: '비교', stocks: [A, B, { code: '069500', name: '이티에프', etf: true }, { code: '000001', name: '넷째' }] });
  assert.deepEqual(data.cards.map((c) => c.code), ['005930', '000660', '069500']);
  assert.equal(f.calls.filter((c) => c.tr.endsWith('list.json')).length, 2);
  assert.ok(f.calls.length < 50, `${f.calls.length}회`);
}));

test('일반 질문은 시세를 부르지 않는다', () => run({ answers: ['한 줄 답: PER은 주가를 주당순이익으로 나눈 값입니다. 예: 10,000원 ÷ 1,000원 = 10배'] }, async (f) => {
  const { data } = await post('/chat', { question: 'PER이 뭐야?' });
  assert.equal(f.calls.length, 1);
  assert.deepEqual(data.warnings, []);
}));

test('관심종목 전체 질문: 15종목이어도 호출 50회 안', () => run({ answers: [GOOD.replace('2,400억원', '없음')], jumps: Object.fromEntries([...Array(15)].map((_, i) => [`1000${10 + i}`, 5])) }, async (f) => {
  const watch = [...Array(15)].map((_, i) => ({ code: `1000${10 + i}`, name: `종목${i}` }));
  const { status } = await post('/chat', { question: '내 종목 어때', watch });
  assert.equal(status, 200);
  assert.ok(f.calls.length + 4 < 50, `${f.calls.length}회`); // 중계(302)·재요청 여유
}));

test('중요한 변화: 크게 움직인 종목이 먼저, 뉴스 제목 붙음, 잠잠하면 수급만', () => run({ jumps: { '000660': -7 } }, async () => {
  const { data } = await post('/changes', { items: [A, B] });
  assert.equal(data.rows[0].code, '000660');
  assert.equal(data.rows[0].events[0].kind, 'move');
  assert.match(data.rows[0].events[0].text, /하루에 7\.0% 내렸어요/);
  assert.ok(data.rows[0].events.some((e) => e.kind === 'vol'));
  assert.equal(data.rows[0].news.length, 1);
  assert.ok(!data.rows[1].events.some((e) => e.kind === 'move'));
}));

test('PIN이 틀리면 막는다', async () => {
  assert.equal((await post('/chat', { question: 'x' }, { 'x-pin': '2' })).status, 401);
  assert.equal((await post('/changes', { items: [A] }, { 'x-pin': '2' })).status, 401);
});

// ---- 질문에서 종목 찾기 (실제 stocks.json) ----
const ctx = {}; vm.createContext(ctx); vm.runInContext(readFileSync(new URL('../match.js', import.meta.url), 'utf8'), ctx);
const list = JSON.parse(readFileSync(new URL('../stocks.json', import.meta.url), 'utf8')).items.map(([code, name, market, g]) => ({ code, name, market, etf: g === 'EF' }));
const find = (q, w = []) => [...ctx.StockMatch.findStocks(q, list, w)].map((s) => s.name);
for (const [q, want, w] of [
  ['삼성전자 왜 움직였어?', ['삼성전자']],
  ['삼성전자 우량해?', ['삼성전자']],
  ['삼성전자우 배당은?', ['삼성전자우']],
  ['sk 하이닉스랑 삼전 비교해줘', ['SK하이닉스', '삼성전자']],
  ['네이버 실적 어때', ['NAVER']],
  ['LG전자 실적', ['LG전자']],
  ['LG 어때?', ['LG']],
  ['005930 어때', ['삼성전자']],
  ['투자 대상이 뭐야?', []],
  ['PER이 뭐야?', []],
  ['반도체 업황 좋아지고 있어?', []],
  ['기아 실적', ['기아']],
  ['한화오션 수주', ['한화오션']],
  ['배당다우 어때?', ['TIGER 미국배당다우존스'], ['458730']],
]) test(`종목 찾기: ${q}`, () => assert.deepEqual(find(q, w), want));
