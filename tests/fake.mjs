// 가짜 한국투자·AI 응답. 실제 Worker 코드를 인터넷 없이 돌려 보기 위한 것 (모두 지어낸 숫자)
import worker from '../worker.js';

export const ORIGIN = 'https://hwmill.github.io';
export const env = { KIS_ENV: 'real', KIS_APP_KEY: 'x', KIS_APP_SECRET: 'x', ACCESS_PIN: '1', GEMINI_API_KEY: 'x', DART_API_KEY: 'dart-secret' };

const ymd = (t) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '');
function days(n) { // 최근 평일 n개 (오래된 순, KST)
  const out = [];
  for (let t = Date.now() + 9 * 3600e3; out.length < n; t -= 86400e3) if (![0, 6].includes(new Date(t).getUTCDay())) out.unshift(ymd(t));
  return out;
}
// 마지막 날 jump%만큼 움직이는 완만한 일봉
export function bars(jump = 0, base = 10000) {
  const d = days(100);
  let prev = base;
  return d.map((day, i) => {
    const c = i === 99 ? Math.round(prev * (1 + jump / 100)) : Math.round(base * (1 + Math.sin(i / 7) * 0.02));
    prev = c;
    return { stck_bsop_date: day, stck_oprc: `${c}`, stck_hgpr: `${Math.round(c * 1.005)}`, stck_lwpr: `${Math.round(c * 0.995)}`, stck_clpr: `${c}`, acml_vol: i === 99 && jump ? '300000' : '100000' };
  });
}

// 주·월·연봉: 기간 안 날짜를 하루씩 훑어 기간마다 마지막 평일 한 줄, 최신순 최대 100개 (listed = 상장일)
function periodRows(per, from, to, listed = '20150105') {
  const day = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8));
  const out = new Map();
  for (let t = day(to); t >= Math.max(day(from), day(listed)); t -= 86400e3) {
    const dow = new Date(t).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const key = per === 'W' ? t - (dow - 1) * 86400e3 : ymd(t).slice(0, per === 'M' ? 6 : 4);
    if (!out.has(key)) { const c = Math.round(10000 * (1 + Math.sin(t / 2e10) * 0.3)); out.set(key, { stck_bsop_date: ymd(t), stck_oprc: `${Math.round(c * 0.98)}`, stck_hgpr: `${Math.round(c * 1.03)}`, stck_lwpr: `${Math.round(c * 0.95)}`, stck_clpr: `${c}`, acml_vol: '1000' }); }
  }
  return [...out.values()].slice(0, 100);
}

// 가짜 DART: 분기 매출·영업이익(억원). 2026년 9월까지 보고서가 나온 것으로 함
const Q = { 202503: [10000, 900], 202506: [11000, 1100], 202509: [12000, 1300], 202512: [13000, 1200], 202603: [12000, 1500], 202606: [14000, 2100], 202609: [16000, 2400] };
function dart(url, opts) {
  if (opts.dartDown) throw new Error('connect ' + url); // 실제처럼 주소(키 포함)가 오류에 섞인 경우
  const g = (k) => url.searchParams.get(k);
  if (url.pathname.endsWith('list.json')) return new Response(JSON.stringify({ status: '000', list: [{ report_nm: '분기보고서 (2026.09)', rcept_dt: '20261114', rcept_no: '20261114000001' }] }));
  const m = { 11013: 3, 11012: 6, 11014: 9, 11011: 12 }[g('reprt_code')], y = +g('bsns_year');
  if (y * 100 + m > 202609) return new Response(JSON.stringify({ status: '013', message: '조회된 데이타가 없습니다.' }));
  const at = (yy, mm) => Q[yy * 100 + mm];
  const cum = (yy, i) => { let s = 0; for (let k = 3; k <= m; k += 3) { if (!at(yy, k)) return ''; s += at(yy, k)[i]; } return (s * 1e8).toLocaleString('en-US'); };
  const one = (yy, i) => (m === 12 ? cum(yy, i) : at(yy, m) ? (at(yy, m)[i] * 1e8).toLocaleString('en-US') : '');
  const row = (nm, i, fs) => ({ fs_div: fs, sj_div: 'IS', account_nm: nm, thstrm_dt: `${y}.01.01 ~ ${y}.${String(m).padStart(2, '0')}.30`, thstrm_amount: one(y, i), frmtrm_amount: one(y - 1, i), ...(m === 12 ? {} : { thstrm_add_amount: cum(y, i), frmtrm_add_amount: cum(y - 1, i) }) });
  return new Response(JSON.stringify({ status: '000', list: [
    { ...row('매출액', 0, 'OFS'), thstrm_amount: '1' }, { fs_div: 'CFS', sj_div: 'BS', account_nm: '부채총계', thstrm_amount: (30000e8).toLocaleString('en-US') }, { fs_div: 'CFS', sj_div: 'BS', account_nm: '자본총계', thstrm_amount: (60000e8).toLocaleString('en-US') },
    row('매출액', 0, 'CFS'), row('영업이익(손실)', 1, 'CFS'), row('당기순이익(손실)', 1, 'CFS')] }));
}

// 가짜 야후: 사흘 전까지 7일치 (마지막 값이 지금 값)
function yahoo(symbol, opts) {
  if ((opts.yahooFail || []).includes(symbol)) return new Response('Too Many Requests', { status: 429 });
  const v = { 'BZ=F': [93, 92, 91, 90, 89, 87, 90.26], '^TNX': [5, 5, 5, 5, 5.05, 5.06, 5.2], 'KRW=X': [1330, 1331, 1332, 1333, null, 1334, 1326.8], '^MOVE': [80, 81, 82, 83, 84, 88, 100.3] }[symbol];
  const t = v.map((_, i) => Math.floor(Date.now() / 1000) - (9 - i) * 86400);
  return new Response(JSON.stringify({ chart: { result: [{ meta: { regularMarketPrice: v[6], regularMarketTime: t[6], gmtoffset: 0 }, timestamp: t, indicators: { quote: [{ close: v }] } }] } }));
}

// opts: { jumps: {코드: %}, fail: [TR], answers: [AI 답], } → { calls, restore }
export function install(opts = {}) {
  const calls = [];
  const orig = globalThis.fetch;
  const answers = [...(opts.answers || [])];
  const ok = (o) => new Response(JSON.stringify({ rt_cd: '0', ...o }));
  globalThis.fetch = async (u, init = {}) => {
    const url = new URL(String(u));
    const tr = (init.headers || {}).tr_id || url.pathname;
    calls.push({ tr, url, body: init.body });
    if (url.pathname.endsWith('/tokenP')) return new Response(JSON.stringify({ access_token: 't', expires_in: 86400 }));
    if (url.host === 'www.youtube.com') return new Response(JSON.stringify({ title: '가짜 영상 제목', author_name: '가짜 채널' }));
    if (url.host.endsWith('finance.yahoo.com')) return yahoo(decodeURIComponent(url.pathname.split('/').pop()), opts);
    if (url.host.includes('generativelanguage') && (opts.aiStatus || []).length) return new Response(JSON.stringify({ error: { message: '가짜 오류' } }), { status: opts.aiStatus.shift() });
    if (url.host.includes('generativelanguage')) return new Response(JSON.stringify({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: answers.length > 1 ? answers.shift() : answers[0] || '' }] } }] }));
    if (url.host === 'opendart.fss.or.kr') return dart(url, opts);
    if ((opts.fail || []).includes(tr)) return new Response(JSON.stringify({ rt_cd: '1', msg_cd: 'TEST', msg1: '지원하지 않음' }));
    const code = url.searchParams.get('FID_INPUT_ISCD') || url.searchParams.get('fid_input_iscd');
    if (tr === 'FHKST03010100') {
      const per = url.searchParams.get('FID_PERIOD_DIV_CODE');
      if (per !== 'D') return ok({ output1: {}, output2: periodRows(per, url.searchParams.get('FID_INPUT_DATE_1'), url.searchParams.get('FID_INPUT_DATE_2'), opts.listed) });
      const b = bars((opts.jumps || {})[code] || 0);
      const c = +b[99].stck_clpr, p = +b[98].stck_clpr;
      return ok({ output1: { hts_kor_isnm: code, stck_prpr: c, prdy_vrss: c - p, prdy_ctrt: ((c / p - 1) * 100).toFixed(2), per: '12.3', pbr: '1.10', lstn_stcn: '1000000' }, output2: [...b].reverse() });
    }
    if (tr === 'FHKST01010100') { const b = bars((opts.jumps || {})[code] || 0); const c = +b[99].stck_clpr, p = +b[98].stck_clpr; return ok({ output: { stck_prpr: c, prdy_vrss: c - p, prdy_ctrt: ((c / p - 1) * 100).toFixed(2), stck_hgpr: c, stck_lwpr: c, acml_vol: 1 } }); }
    if (tr === 'FHKST01010900') return ok({ output: days(30).reverse().map((d) => ({ stck_bsop_date: d, frgn_ntby_qty: '100', orgn_ntby_qty: '-50' })) });
    if (tr === 'FHKUP03500100') return ok({ output2: days(40).map((d, i) => ({ stck_bsop_date: d, bstp_nmix_prpr: 2500 + i })) });
    if (tr === 'FHKST01011800') return ok({ output: [{ data_dt: days(1)[0], data_tm: '101500', hts_pbnt_titl_cntt: '회원사 A, 가짜 신제품 공개', dorg: '가짜뉴스사' }, { data_dt: days(1)[0], data_tm: '100000', hts_pbnt_titl_cntt: '회원사 A, 가짜 신제품 공개', dorg: '가짜뉴스사' }] });
    if (tr === 'FHKST663300C0') return ok({ output: [{ stck_bsop_date: '20261201', mbcr_name: '가증권', invt_opnn: 'BUY', hts_goal_prc: '13000' }, { stck_bsop_date: '20261101', mbcr_name: '가증권', invt_opnn: 'BUY', hts_goal_prc: '9000' }, { stck_bsop_date: '20261110', mbcr_name: '나증권', invt_opnn: '중립', hts_goal_prc: '11000' }] });
    if (tr === 'FHKST03010230') return ok({ output2: [] }); // 분봉은 비워 둠
    throw new Error('가짜 응답 없음: ' + tr);
  };
  return { calls, restore: () => { globalThis.fetch = orig; } };
}
export async function get(path) {
  const res = await worker.fetch(new Request('https://w' + path, { headers: { Origin: ORIGIN, 'x-pin': '1' } }), env);
  return { status: res.status, data: await res.json() };
}
export async function post(path, body, headers = {}) {
  const res = await worker.fetch(new Request('https://w' + path, { method: 'POST', headers: { Origin: ORIGIN, 'x-pin': '1', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }), env);
  return { status: res.status, data: await res.json() };
}
export const GOOD = '한 줄 답: 분기 실적은 1년 전보다 늘었습니다.\n근거:\n- 영업이익 2,400억원\n다르게 볼 점: 한 분기만으로 판단하기 어렵습니다.\n확인할 것: 다음 분기 영업이익률\n이어서 물어보기:\n- 부채는 어때?\n- 외국인은 사고 있어?\n- 목표주가는 얼마야?';
