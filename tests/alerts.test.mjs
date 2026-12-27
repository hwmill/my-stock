import test from 'node:test';
import assert from 'node:assert/strict';
import { env as base, install, fakeKv, cron, api } from './fake.mjs';

const b = (x) => Buffer.from(x).toString('base64url');
const un = (s) => new Uint8Array(Buffer.from(s, 'base64url'));
// 2026-12-28(월) 한국 시각으로 고정
const at = (hm, day = 28) => Date.parse(`2026-12-${day}T${hm}:00+09:00`);
async function setup(t, opts = {}) {
  const v = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign'])).privateKey);
  const phone = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', phone.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const env = { ...base, TOKEN_KV: fakeKv(), VAPID_PRIVATE_KEY: `${v.d}.${v.x}.${v.y}` };
  const f = install(opts);
  t.after(() => f.restore());
  const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/fake', keys: { p256dh: b(pub), auth: b(auth) } };
  // 폰에서 푸는 쪽을 따로 구현해 암호 형식을 확인 (RFC 8291)
  const open = async (body) => {
    const d = new Uint8Array(body); const salt = d.slice(0, 16); const srv = d.slice(21, 86);
    assert.equal(d[20], 65);
    const hk = async (s, ikm, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', srv, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, phone.privateKey, 256));
    const ikm = await hk(auth, shared, Buffer.concat([Buffer.from('WebPush: info\0'), pub, srv]), 32);
    const key = await crypto.subtle.importKey('raw', await hk(salt, ikm, Buffer.from('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
    const out = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: await hk(salt, ikm, Buffer.from('Content-Encoding: nonce\0'), 12) }, key, d.slice(86)));
    assert.equal(out.at(-1), 2);
    return JSON.parse(Buffer.from(out.slice(0, -1)).toString());
  };
  const pushes = () => f.calls.filter((c) => c.tr === 'push');
  return { env, f, sub, open, pushes, v, run: async (ms) => { t.mock.timers.setTime(ms); await cron(env, ms); } };
}
const clock = (t, ms) => t.mock.timers.enable({ apis: ['Date'], now: ms });
const item = { code: '005930', name: '종목A', market: 'KOSPI' };

test('시험 알림: 폰이 풀 수 있는 암호문과 올바른 서명', async (t) => {
  clock(t, at('10:00'));
  const s = await setup(t);
  assert.equal((await api(s.env, 'POST', '/alerts', { sub: s.sub, items: [item] })).status, 200);
  assert.equal((await api(s.env, 'POST', '/alerts/test')).status, 200);
  const c = s.pushes()[0];
  assert.equal((await s.open(c.body)).title, '시험 알림');
  const [, jwt] = c.headers.authorization.match(/^vapid t=([^,]+), k=/);
  const [h, p, sig] = jwt.split('.');
  const key = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x: s.v.x, y: s.v.y }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, un(sig), Buffer.from(`${h}.${p}`)));
  assert.equal(JSON.parse(Buffer.from(p, 'base64url')).aud, 'https://fcm.googleapis.com');
});

test('정한 가격에 닿으면 한 번만 알리고, 벗어났다 다음 날 다시 닿으면 또 알림', async (t) => {
  clock(t, at('10:00'));
  const s = await setup(t);
  await api(s.env, 'POST', '/alerts', { sub: s.sub, items: [{ ...item, stop: 99999, buy: 777 }], opts: { ma: false, support: false, move: false } });
  assert.ok(!s.env.TOKEN_KV.m.get('alerts:cfg').includes('777'), '매수가는 저장하지 않음');
  await s.run(at('10:00')); await s.run(at('10:05')); await s.run(at('10:00', 29));
  assert.equal(s.pushes().length, 1);
  const m = await s.open(s.pushes()[0].body);
  assert.match(m.body, /정한 손절가 99,999원 이하/);
  assert.equal(m.url, '#/s/005930');
  await api(s.env, 'POST', '/alerts', { items: [{ ...item, stop: 1 }] }); await s.run(at('10:10', 29));
  await api(s.env, 'POST', '/alerts', { items: [{ ...item, stop: 99999 }] }); await s.run(at('10:00', 30));
  assert.equal(s.pushes().length, 2);
});

test('크게 움직임은 하루 한 번, 두 번째 확인부터는 현재가만 조회', async (t) => {
  clock(t, at('10:00'));
  const s = await setup(t, { jumps: { '005930': 6 } });
  await api(s.env, 'POST', '/alerts', { sub: s.sub, items: [item], opts: { ma: false, support: false } });
  await s.run(at('10:00')); await s.run(at('10:05'));
  assert.equal(s.pushes().length, 1);
  assert.match((await s.open(s.pushes()[0].body)).body, /전일보다 6\.0% 올랐어요/);
  assert.equal(s.f.calls.filter((c) => c.tr === 'FHKST03010100').length, 1);
  await s.run(at('10:00', 29));
  assert.equal(s.pushes().length, 2);
});

test('장 시간 밖과 휴장일에는 알리지 않음', async (t) => {
  clock(t, at('15:50'));
  const s = await setup(t, { jumps: { '005930': 6 } });
  await api(s.env, 'POST', '/alerts', { sub: s.sub, items: [item] });
  await s.run(at('15:50')); await s.run(at('09:00'));
  assert.equal(s.f.calls.length, 0);
  await s.run(at('10:00', 27)); // 일요일: 가짜 일봉의 마지막 날이 오늘이 아님
  assert.equal(s.pushes().length, 0);
  assert.match((await api(s.env, 'GET', '/alerts')).data.note, /휴장/);
});

test('못 보내면 다음 확인 때 다시, 만료된 기기는 지움', async (t) => {
  clock(t, at('10:00'));
  const o = { jumps: { '005930': 6 }, pushStatus: 500 };
  const s = await setup(t, o);
  await api(s.env, 'POST', '/alerts', { sub: s.sub, items: [item] });
  await s.run(at('10:00'));
  assert.match((await api(s.env, 'GET', '/alerts')).data.error, /500/);
  o.pushStatus = 410;
  await s.run(at('10:05'));
  assert.equal((await api(s.env, 'GET', '/alerts')).data.devices, 0);
});

test('아침 요약과 15종목 호출 수', async (t) => {
  clock(t, at('08:30'));
  const items = [...Array(15)].map((_, i) => ({ code: `1000${10 + i}`, name: `종목${i}` }));
  const s = await setup(t, { jumps: Object.fromEntries(items.slice(0, 6).map((i) => [i.code, -5])) });
  await api(s.env, 'POST', '/alerts', { sub: s.sub, items });
  await s.run(at('08:30'));
  assert.ok(s.f.calls.length < 50, `${s.f.calls.length}회`);
  const m = await s.open(s.pushes()[0].body);
  assert.match(m.title, /아침 요약/);
  assert.match(m.body, /외 \d+종목/);
});

test('이상한 알림 주소는 받지 않음', async (t) => {
  clock(t, at('10:00'));
  const s = await setup(t);
  assert.equal((await api(s.env, 'POST', '/alerts', { sub: { ...s.sub, endpoint: 'https://example.com/x' } })).status, 400);
});
