import test from 'node:test';
import assert from 'node:assert/strict';
import { install, post, get } from './fake.mjs';

const A = { code: '005930', name: '종목A', market: 'KOSPI', owned: true };
const B = { code: '000660', name: '종목B', market: 'KOSPI' };
const day = (back) => new Date(Date.now() + 9 * 3600e3 - back * 86400e3).toISOString().slice(0, 10).replace(/-/g, '');
const VIDEO = { title: 'AI가 지은 제목', shot: day(0), points: ['공습으로 유가가 올라 금리 부담이 커졌다'], claims: [{ ind: 'brent', value: '90달러', text: '90달러 위' }, { ind: 'us10y', value: 4.0, text: '4%' }], levels: [{ ind: 'brent', value: 120, text: '심각' }, { ind: 'brent', value: 100, text: '경계' }, { ind: 'brent', value: 9999, text: '말이 안 됨' }, { ind: 'gold', value: 10, text: '모르는 지표' }], stocks: [{ name: '종목B', say: '보류' }], weak: '휴전하면 달라진다' };
const stock = (s, stance = '보류') => ({ code: s.code, stance, effect: '불리', why: '유가가 올라 부담입니다', check: '브렌트유 100달러' });
const OUT = { now: '브렌트유 90.26달러로 경계선 아래입니다', zones: [{ view: 'ㄱ', plan: 'a' }, { view: 'ㄴ', plan: 'b' }, { view: 'ㄷ', plan: 'c' }], stocks: [stock(A), stock(B)], against: '휴전 가능성' };
const run = async (opts, fn) => { const f = install(opts); try { return await fn(f); } finally { f.restore(); } };
const ai = (f) => f.calls.filter((c) => c.url.host.includes('generativelanguage')).map((c) => JSON.parse(c.body));

test('유튜브 주소: 영상을 AI에 넘기고, 제목은 유튜브 것을 쓰고, 이상한 기준선은 버린다', () => run({ answers: ['```json\n' + JSON.stringify(VIDEO) + '\n```'] }, async (f) => {
  for (const url of ['http://www.youtube.com/watch?v=abcdefghijk', 'https://youtu.be/abcdefghijk?si=x', 'https://m.youtube.com/watch?app=desktop&v=abcdefghijk', 'https://www.youtube.com/live/abcdefghijk']) {
    const { status, data } = await post('/video', { input: url });
    assert.equal(status, 200, url);
    assert.equal(data.video.id, 'abcdefghijk');
    assert.equal(data.video.title, '가짜 영상 제목');
    assert.equal(data.video.from, 'video');
    assert.deepEqual(data.video.levels.map((l) => l.value), [100, 120]);
    assert.equal(data.video.claims[0].value, 90);
  }
  const part = ai(f)[0].contents[0].parts[0];
  assert.equal(part.file_data.file_uri, 'https://www.youtube.com/watch?v=abcdefghijk');
}));

test('긴 글은 글로 읽고, 주소도 글도 아니면 AI를 부르지 않는다', () => run({ answers: [JSON.stringify(VIDEO)] }, async (f) => {
  const ok = await post('/video', { input: '영상 정리 https://youtu.be/abcdefghijk ' + '유가가 오른다. '.repeat(40) });
  assert.equal(ok.data.video.from, 'text');
  assert.ok(!JSON.stringify(ai(f)[0]).includes('file_data'));
  const n = ai(f).length;
  for (const input of ['', '안녕', 'https://example.com/watch?v=abcdefghijk']) assert.equal((await post('/video', { input })).status, 400);
  assert.equal(ai(f).length, n);
}));

test('영상 설정을 모델이 안 받으면(400) 기본 설정으로 한 번 더, 그래도 안 되면 글 붙여넣기를 안내', async () => {
  await run({ answers: [JSON.stringify(VIDEO)], aiStatus: [400] }, async (f) => {
    assert.equal((await post('/video', { input: 'https://youtu.be/abcdefghijk' })).status, 200);
    assert.ok(ai(f)[0].generationConfig.mediaResolution);
    assert.ok(!ai(f)[1].generationConfig.mediaResolution && !ai(f)[1].contents[0].parts[0].videoMetadata);
  });
  await run({ aiStatus: [400, 400] }, async () => assert.match((await post('/video', { input: 'https://youtu.be/abcdefghijk' })).data.error, /붙여넣어도/));
});

test('지표: 하루·5일 변화를 계산하고, 하나가 막혀도 나머지를 준다', () => run({ yahooFail: ['^MOVE'] }, async () => {
  const { data } = await get('/macro');
  const b = data.items.find((x) => x.key === 'brent');
  assert.equal(b.text, '90.26달러');
  assert.equal(b.chg1, +((90.26 / 87 - 1) * 100).toFixed(2));
  assert.equal(data.items.find((x) => x.key === 'us10y').chgUnit, '%p');
  assert.match(data.items.find((x) => x.key === 'move').error, /야후/);
}));

test('전망: 지금 구간과 영상 값 비교는 코드가 정하고, 종목 의견을 돌려준다', () => run({ answers: [JSON.stringify(OUT)] }, async () => {
  const { status, data } = await post('/outlook', { video: VIDEO, items: [A, B] });
  assert.equal(status, 200, JSON.stringify(data));
  assert.deepEqual(data.zones.rows.map((z) => [z.range, z.now]), [['100달러 미만', true], ['100달러 ~ 120달러', false], ['120달러 이상', false]]);
  assert.equal(data.zones.rows[1].plan, 'b');
  assert.deepEqual(data.claims.map((c) => c.off), [false, true]);
  assert.ok(data.notes.some((x) => /영상을 찍기 전/.test(x)), '주말에 낀 옛 지표 알림');
  assert.equal(data.stocks.length, 2);
  assert.deepEqual(data.warnings, []);
  assert.equal(data.retries, 0);
}));

test('전망: 점수가 낮은 종목은 검토 가능으로 올리지 않고, 없는 가격 · 빠진 종목은 경고', () => run({ answers: [JSON.stringify({ ...OUT, now: '77,777원에서 추천', stocks: [stock(A, '검토 가능'), { code: '999999', stance: '보류', why: 'x' }] })] }, async () => {
  const { data } = await post('/outlook', { video: VIDEO, items: [A, B] });
  const a = data.stocks.find((x) => x.code === A.code);
  assert.equal(a.stance, a.total < 50 ? '관망' : '검토 가능');
  assert.equal(data.stocks.length, 1);
  assert.equal(data.retries, 1);
  assert.match(data.warnings.join(), /77,777원/);
  assert.match(data.warnings.join(), /빠진 종목: 종목B/);
}));

test('전망: 지표가 모두 막혀도 답하고 지금 구간은 비운다. AI 답이 깨지면 오류', async () => {
  await run({ answers: [JSON.stringify(OUT)], yahooFail: ['BZ=F', '^TNX', 'KRW=X', '^MOVE'] }, async () => {
    const { status, data } = await post('/outlook', { video: VIDEO, items: [A, B] });
    assert.equal(status, 200);
    assert.ok(data.zones.rows.every((z) => !z.now));
    assert.equal(data.notes.filter((x) => /가져오지 못함/.test(x)).length, 4);
  });
  await run({ answers: ['죄송합니다'] }, async () => assert.equal((await post('/outlook', { video: VIDEO, items: [A] })).status, 502));
});

test('15종목 + 지표가 모두 막힌 최악의 경우에도 무료 요청 50회 안', () => run({ answers: [JSON.stringify(OUT)], yahooFail: ['BZ=F', '^TNX', 'KRW=X', '^MOVE'] }, async (f) => {
  const items = Array.from({ length: 15 }, (_, i) => ({ code: String(100000 + i), name: `종목${i}`, market: i % 2 ? 'KOSDAQ' : 'KOSPI' }));
  await post('/outlook', { video: VIDEO, items });
  const relayExtra = 4; // 중계를 쓰면 AI 한 번이 요청 2회 이상(302 따라가기)
  assert.ok(f.calls.length + relayExtra <= 50, `${f.calls.length}회`);
}));
