import test from 'node:test';
import assert from 'node:assert/strict';
import '../advice.js';
import { install, post } from './fake.mjs';
const A = globalThis.StockAdvice;
const stocks = [{ code: '000001', name: '가나' }, { code: '000002', name: '가나전자' }, { code: '000003', name: '다라' }, { code: '000004', name: '마바' }];
const REC = `**추천 종목:**
■ 가나전자 · 점수 74점 · 보유 중
- 매수 추천가: 1차 10,000원 · 2차 9,800원 (20일선 근처)
- 손절: 종가 9,600원 이하로 마감하면 손절 (1차 매수가 대비 -4%)
- 매도 목표: 1차 10,900원 (20일 고점, +9%) · 추천 이유: 정배열에 외국인 순매수
지금은 피할 종목: 1~3개
- 다라 (000003) — 중심선 하락
참고용 정보이며 투자 판단과 책임은 본인에게 있습니다.`;

test('AI 추천 글에서 종목 · 가격 · 이유를 뽑는다 (비슷한 이름은 긴 쪽)', () => {
  const r = A.parseRecommend(REC, stocks);
  assert.deepEqual(r.picks, [{ code: '000002', buy: 10000, stop: 9600, sell: 10900, why: '정배열에 외국인 순매수' }]);
  assert.deepEqual(r.avoid, [{ code: '000003', why: '중심선 하락' }]);
  assert.deepEqual(A.parseRecommend('추천 종목: 지금은 추천할 종목 없음\n지금은 피할 종목: 마바 — 과열', stocks), { picks: [], avoid: [{ code: '000004', why: '과열' }] });
});
test('매수·매도 답을 구역으로 나누고, 형식이 깨지면 null', () => {
  const r = A.parseOpinion('## 결론: 보유 유지. 추세가 살아 있음\n**매수 추천가**: 추가 매수: 권하지 않음 (10,900원 저항이 가까움)\n매도 추천가: 1차 10,900원\n손절 기준: 종가 9,600원 이하로 마감하면 손절\n판단 근거:\n- 정배열\n- RSI 55\n반대 근거: 거래량이 적음\n참고용 정보이며 투자 판단과 책임은 본인에게 있습니다.');
  assert.deepEqual(r, { verdict: '보유 유지. 추세가 살아 있음', why: ['정배열', 'RSI 55'], but: ['거래량이 적음'], noBuy: true });
  assert.equal(A.parseOpinion('모르겠습니다'), null);
});
test('정렬: 추천 먼저 · 보유 먼저 · 내 순서', () => {
  const w = [{ code: '000001', buy: 0 }, { code: '000002', buy: 0 }, { code: '000003', buy: 100 }, { code: '000004', buy: 0 }, { code: '000005', buy: 0 }];
  const adv = { scores: [{ code: '000001', total: 55 }, { code: '000002', total: 74 }, { code: '000003', total: 60 }, { code: '000004', total: 62 }], picks: [{ code: '000002' }], avoid: [{ code: '000003' }] };
  const go = (m, a = adv) => A.sortWatch(w, a, m).map((x) => x.code.slice(-1)).join('');
  assert.equal(go('rec'), '24135');
  assert.equal(go('own'), '32415');
  assert.equal(go('my'), '12345');
  assert.equal(go('rec', null), '12345', 'AI 의견이 없으면 내 순서');
});
test('다시 묻는 때: 장중 1시간 · 장이 열리거나 닫힐 때, 주말에는 그대로', () => {
  const k = (s) => Date.parse(s + '+09:00');
  assert.equal(A.isStale(k('2027-01-04T10:00'), k('2027-01-04T10:59')), false);
  assert.equal(A.isStale(k('2027-01-04T10:00'), k('2027-01-04T11:01')), true);
  assert.equal(A.isStale(k('2027-01-04T15:20'), k('2027-01-04T15:31')), true);
  assert.equal(A.isStale(k('2027-01-08T16:00'), k('2027-01-11T08:50')), false);
  assert.equal(A.isStale(k('2027-01-08T16:00'), k('2027-01-11T09:00')), true);
  assert.equal(A.isStale(0, k('2027-01-04T10:00')), true);
});
test('보유 종목은 매수가 없이 보유 여부만 보내도 보유 중으로 묻는다', async () => {
  const f = install({ answers: ['결론: 보유 유지'] });
  try {
    const { data } = await post('/ask', { preset: 'trade', facts: ['현재가 10,000원'], price: 10000, holding: { owned: true } });
    assert.match(data.sent, /보유 중/);
    assert.doesNotMatch(data.sent, /미보유 \(/);
  } finally { f.restore(); }
});
