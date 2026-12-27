// 물어보기 화면(#/ask)과 홈의 '중요한 변화'. index.html의 공용 함수($, store, call, esc, fmt, mdLite …)를 쓴다.
// 대화·노트·대상 종목은 이 폰(localStorage)에만 저장한다. AI에는 종목과 보유 여부만 보내고 매수가·수량은 보내지 않는다.
const ASK_MAX = 30;   // 보관할 말풍선 수
const NOTE_MAX = 50;  // 보관할 노트 수
const CHANGE_TTL = 30 * 60 * 1000; // 중요한 변화 다시 찾는 간격
const readJson = (k, d) => { try { const v = JSON.parse(store.get(k, 'null')); return v === null ? d : v; } catch { return d; } };
let askLog = readJson('askLog', []);
let askCtx = readJson('askCtx', []);   // 이어서 물을 종목 [{code,name}]
let askNotes = readJson('askNotes', []);
let askBusy = false;

const OLD_WORKER = '이 기능은 Worker를 새 코드로 바꿔야 켜져요. Cloudflare에서 my-stock → Edit code에 최신 worker.js를 붙여넣고 Deploy 하세요.';
async function callNew(path, body) {
  try {
    return await call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error(/없는 주소/.test(e.message) ? OLD_WORKER : e.message);
  }
}
const dayText = (d) => (/^\d{8}$/.test(d || '') ? `${+d.slice(4, 6)}/${+d.slice(6)}` : '');
const eokText = (x) => { if (x === null) return '-'; const a = Math.abs(x); return (x < 0 ? '-' : '') + (a >= 10000 ? `${(a / 10000).toFixed(a >= 1000000 ? 0 : 1)}조` : `${fmt(a)}억`); };
const askItem = (s) => { const w = getWatch().find((x) => x.code === s.code); return { code: s.code, name: s.name, market: marketOfCode(s.code), etf: isEtf(s.code), owned: !!(w && w.buy) }; };
// DART 회사 고유번호표: ZIP을 받아 폰에서 풀고 상장사만 { 종목코드: 고유번호 }로 30일 보관
let dartFail = 0;
async function dartCorps() {
  const saved = readJson('dartCorps', null);
  if (saved && Date.now() - saved.at < 30 * 86400e3) return saved.map;
  if (Date.now() - dartFail < 10 * 60e3) return saved ? saved.map : {};
  try {
    const res = await fetch(store.get('workerUrl', '').replace(/\/+$/, '') + '/dart-corps', { headers: { 'x-pin': store.get('pin', '') } });
    if (!res.ok) throw new Error('받기 실패');
    const map = await unzipCorps(await res.arrayBuffer());
    if (!Object.keys(map).length) throw new Error('빈 목록');
    store.set('dartCorps', JSON.stringify({ at: Date.now(), map }));
    return map;
  } catch { dartFail = Date.now(); return saved ? saved.map : {}; }
}
async function unzipCorps(buf) {
  const v = new DataView(buf);
  let end = buf.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('ZIP이 아님');
  const dir = v.getUint32(end + 16, true); // 첫 파일(CORPCODE.xml)만 들어 있음
  const method = v.getUint16(dir + 10, true), size = v.getUint32(dir + 20, true), head = v.getUint32(dir + 42, true);
  const from = head + 30 + v.getUint16(head + 26, true) + v.getUint16(head + 28, true);
  let body = new Blob([new Uint8Array(buf, from, size)]).stream();
  if (method === 8) body = body.pipeThrough(new DecompressionStream('deflate-raw'));
  const reader = body.getReader(), dec = new TextDecoder();
  const map = {};
  let rest = '';
  for (;;) { // 풀면 수십 MB라 조각으로 읽음
    const { value, done } = await reader.read();
    rest += done ? dec.decode() : dec.decode(value, { stream: true });
    const cut = rest.lastIndexOf('</list>');
    if (cut >= 0) {
      for (const part of rest.slice(0, cut).split('</list>')) {
        const stock = (part.match(/<stock_code>\s*([0-9A-Z]{6})\s*</) || [])[1], corp = (part.match(/<corp_code>\s*(\d{8})\s*</) || [])[1];
        if (stock && corp) map[stock] = corp;
      }
      rest = rest.slice(cut + 7);
    }
    if (done) return map;
  }
}
const corpOf = (map, code) => map[code] || map[code.slice(0, 5) + '0'] || ''; // 우선주는 보통주 회사 번호로
const isEtf = (code) => { const s = stockList && stockList.items.find((x) => x.code === code); return !!(s && s.etf); };

// ---------------------------------------------------------------------
// 홈: 중요한 변화 (Worker가 규칙으로 골라 줌. AI 안 씀)
// ---------------------------------------------------------------------
function drawChanges(data, note) {
  const quiet = data ? data.rows.filter((r) => !r.events.length) : [];
  const hot = data ? data.rows.filter((r) => r.events.length) : [];
  const at = data ? new Date(data.at).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
  $('changes').innerHTML = `<div class="row1"><b>🔔 중요한 변화</b><button id="chgRefresh" class="mini" ${note === '찾는 중' ? 'disabled' : ''}>${note === '찾는 중' ? '찾는 중…' : '다시 찾기'}</button></div>
    ${note && note !== '찾는 중' ? `<div class="err" style="margin-top:8px">${esc(note)}</div>` : ''}
    ${data ? `<div class="note" style="margin-top:4px">${dayText(data.last)} ${esc(data.status === '장중' ? '장중' : '종가')} 기준 · ${at}에 찾음</div>` : note === '찾는 중' ? '<div class="note">관심종목의 일봉과 수급을 살펴보고 있어요. 10~20초 걸려요.</div>' : ''}
    ${hot.map((r) => { const mv = r.events.find((e) => e.kind === 'move'); return `<div class="chg">
      <div class="row1"><button class="link" data-open="${esc(r.code)}">${esc(r.name)}</button><span class="${cls(r.change)}">${fmt(r.price)} (${r.rate > 0 ? '+' : ''}${r.rate}%)</span></div>
      <ul>${r.events.slice(0, 3).map((e) => `<li>${esc(e.text)}</li>`).join('')}</ul>
      ${(r.news || []).slice(0, 2).map((x) => `<div class="news">📰 ${esc(x.title)}${x.d ? ` <span>${dayText(x.d)}</span>` : ''}</div>`).join('')}
      <button class="mini" data-why="${esc(r.code)}" data-name="${esc(r.name)}" data-dir="${mv ? mv.dir : 0}">${mv ? (mv.dir > 0 ? '왜 올랐어?' : '왜 내렸어?') : '무슨 뜻이야?'}</button></div>`; }).join('')}
    ${data && !hot.length ? '<div style="margin-top:8px;font-size:14px">눈에 띄는 변화가 없어요.</div>' : ''}
    ${quiet.length && hot.length ? `<div class="note">나머지 ${quiet.length}종목은 눈에 띄는 변화가 없어요.</div>` : ''}
    ${data && data.failed.length ? `<div class="note">조회 실패: ${esc(data.failed.join(' / '))}</div>` : ''}`;
}
let chgBusy = false;
async function loadChanges(force) {
  const watch = getWatch();
  $('changes').hidden = !watch.length;
  if (!watch.length || chgBusy) return;
  const codes = watch.slice(0, 15).map((w) => w.code).join(',');
  const saved = readJson('changes', null);
  const same = saved && saved.codes === codes ? saved.data : null;
  if (same && !force && Date.now() - new Date(same.at).getTime() < CHANGE_TTL) { drawChanges(same); return; }
  chgBusy = true;
  drawChanges(same, '찾는 중');
  try {
    await loadStocks().catch(() => null);
    const data = await callNew('/changes', { items: watch.map(askItem) });
    store.set('changes', JSON.stringify({ codes, data }));
    drawChanges(data);
  } catch (e) {
    drawChanges(same, e.message);
  } finally {
    chgBusy = false;
  }
}
$('changes').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.id === 'chgRefresh') { loadChanges(true); return; }
  if (b.dataset.open) { cameFromList = true; location.hash = '#/s/' + b.dataset.open; return; }
  if (b.dataset.why) {
    const dir = +b.dataset.dir;
    location.hash = '#/ask';
    sendAsk(`${b.dataset.name} ${dir > 0 ? '왜 올랐어?' : dir < 0 ? '왜 내렸어?' : '최근 변화가 무슨 뜻이야?'}`, [{ code: b.dataset.why, name: b.dataset.name }]);
  }
});

// ---------------------------------------------------------------------
// 물어보기: 근거 카드 (주가선 · 분기 실적 · 뉴스 제목 · 증권사 의견 · 수급)
// ---------------------------------------------------------------------
function sparkSvg(v) {
  if (!v || v.length < 2) return '';
  const lo = Math.min(...v), hi = Math.max(...v), span = hi - lo || 1;
  const x = (i) => 4 + (i / (v.length - 1)) * 292, y = (p) => 6 + (1 - (p - lo) / span) * 48;
  const end = v.length - 1;
  return `<svg class="spark" viewBox="0 0 300 60" role="img" aria-label="최근 ${v.length}거래일 종가. 최저 ${fmt(lo)}원, 최고 ${fmt(hi)}원"><polyline points="${v.map((p, i) => `${x(i).toFixed(1)},${y(p).toFixed(1)}`).join(' ')}"/><circle cx="${x(end)}" cy="${y(v[end]).toFixed(1)}" r="4"/></svg>
    <div class="note" style="margin:0">최근 ${v.length}거래일 종가 · 최저 ${fmt(lo)} · 최고 ${fmt(hi)}</div>`;
}
// 분기 영업이익 막대 + 숫자 표
function incomeHtml(all) {
  const rows = all.map((r) => ({ ...r, op: r.op === null ? 0 : r.op, none: r.op === null }));
  const max = Math.max(0, ...rows.map((r) => r.op)), min = Math.min(0, ...rows.map((r) => r.op)), span = max - min || 1;
  const H = 70, zero = 4 + (max / span) * H, step = 300 / rows.length, bw = Math.min(24, step - 8);
  const label = (r) => `${r.ym.slice(2, 4)}.${r.ym.slice(4)}`;
  const bars = rows.map((r, i) => {
    const h = Math.max(1, (Math.abs(r.op) / span) * H), cx = step * i + step / 2;
    return `<rect x="${(cx - bw / 2).toFixed(1)}" y="${(r.op >= 0 ? zero - h : zero).toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" rx="3"><title>${label(r)} 영업이익 ${eokText(r.op)}원</title></rect><text x="${cx.toFixed(1)}" y="92">${label(r)}</text>`;
  }).join('');
  return `<div class="note" style="margin:6px 0 2px">분기 영업이익</div><svg class="bars" viewBox="0 0 300 96" role="img" aria-label="분기 영업이익 막대. 숫자는 아래 표">${bars}<line x1="0" x2="300" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"/></svg>
    <table class="mdt num"><tr><td>분기</td><td>매출</td><td>영업이익</td><td>순이익</td></tr>${[...rows].reverse().map((r) => `<tr><td>${label(r)}</td><td>${eokText(r.sales)}</td><td>${r.none ? '-' : eokText(r.op)}</td><td>${eokText(r.net)}</td></tr>`).join('')}</table>`;
}
function cardHtml(c, q) {
  const want = { fin: /실적|재무|매출|이익|적자|흑자|비싸|저평가|고평가|밸류|per|pbr|roe|부채|비교/i.test(q), news: /왜|뉴스|공시|이유|급등|급락|올랐|내렸|이슈/.test(q), op: /목표|증권사|의견|전망|컨센/.test(q), flow: /수급|외국인|기관/.test(q) };
  const sec = (key, title, html) => (html ? `<details ${want[key] ? 'open' : ''}><summary>${title}</summary>${html}</details>` : '');
  const q0 = (x) => `<b class="${cls(x)}">${x > 0 ? '+' : ''}${fmt(x)}주</b>`;
  const v = c.val || {};
  const facts = [v.per > 0 && `PER ${v.per.toFixed(1)}`, v.pbr > 0 && `PBR ${v.pbr.toFixed(2)}`, c.ratio && c.ratio.roe !== null && `ROE ${c.ratio.roe.toFixed(1)}%`, c.ratio && `부채비율 ${c.ratio.debt.toFixed(0)}%`].filter(Boolean);
  return `<div class="evi"><div class="row1"><button class="link" data-open="${esc(c.code)}">${esc(c.name)}</button>${c.price ? `<span class="${cls(c.change)}">${fmt(c.price)} (${c.rate > 0 ? '+' : ''}${c.rate}%)</span>` : ''}</div>
    ${sparkSvg(c.closes)}${facts.length ? `<div class="stats" style="padding-left:0">${facts.map((f) => `<span class="chip">${f}</span>`).join('')}</div>` : ''}
    ${sec('fin', '📊 분기 실적', c.income && c.income.length ? incomeHtml(c.income) : '')}
    ${sec('news', '📑 공시 (DART)', c.filings ? c.filings.map((x) => `<div class="news">${x.no ? `<a href="https://dart.fss.or.kr/dsaf001/main.do?rcpNo=${esc(x.no)}" target="_blank" rel="noopener">${esc(x.title)}</a>` : esc(x.title)} <span>${dayText(x.d)}</span></div>`).join('') : '')}
    ${sec('news', '📰 뉴스 제목', c.news ? c.news.map((x) => `<div class="news">${esc(x.title)} <span>${[dayText(x.d), x.by].filter(Boolean).map(esc).join(' · ')}</span></div>`).join('') : '')}
    ${sec('op', '🏦 증권사 의견', c.opinion ? `<div class="news">최근 90일 ${c.opinion.firms}곳${c.opinion.avg ? ` · 목표주가 평균 ${fmt(c.opinion.avg)}원 (${fmt(c.opinion.lo)}~${fmt(c.opinion.hi)})` : ''}</div>${c.opinion.rows.map((r) => `<div class="news">${esc(r.firm)} · ${esc(r.op)}${r.goal ? ` · ${fmt(r.goal)}원` : ''} <span>${dayText(r.d)}</span></div>`).join('')}` : '')}
    ${sec('flow', '👥 외국인·기관', c.flow ? `<div class="news">5일: 외국인 ${q0(c.flow.f5)} · 기관 ${q0(c.flow.o5)}</div><div class="news">${c.flow.days20}일: 외국인 ${q0(c.flow.f20)} · 기관 ${q0(c.flow.o20)}</div>` : '')}
  </div>`;
}
function sourceLine(list) {
  if (!list || !list.length) return '';
  return `<div class="ansMeta">확인한 자료: ${[...new Set(list.filter((s) => s.ok).map((s) => s.label))].map(esc).join(', ') || '없음'} (한국투자·DART)</div>`;
}
// 못 본 자료와 이유는 답 바로 아래에 (맨 아래에 두면 놓치기 쉬움)
function missLine(list) {
  const bad = (list || []).filter((s) => !s.ok);
  return bad.length ? `<div class="warnLine">못 본 자료: ${bad.map((s) => esc(`${s.stock} ${s.label}${s.note ? ` — ${s.note}` : ''}`)).join(' / ')}</div>` : '';
}

// ---------------------------------------------------------------------
// 물어보기: 대화
// ---------------------------------------------------------------------
const EXAMPLES = () => {
  const w = getWatch().filter((x) => !isEtf(x.code));
  const a = w[0] ? w[0].name : '삼성전자', b = w[1] ? w[1].name : 'SK하이닉스';
  return ['내 종목 중에 뭐가 달라졌어?', `${a} 실적 좋아지고 있어?`, `${a} 왜 움직였어?`, `${a}랑 ${b} 비교해줘`, 'PER이 뭐야?'];
};
const askPrev = (i) => (askLog[i - 1] && askLog[i - 1].role === 'user' ? askLog[i - 1].text : '');
function drawAsk() {
  $('askLog').innerHTML = askLog.length
    ? askLog.map((m, i) => (m.role === 'user' ? `<div class="msg user">${esc(m.text)}</div>`
      : m.pending ? `<div class="msg model">${esc(m.text)}</div>`
        : `<div class="msg model${m.error ? ' error' : ''}">${(m.warnings || []).map((w) => `<div class="warnLine">${esc(w)}</div>`).join('')}${m.error ? esc(m.text) : mdLite(m.text).replace(/^(<b>)?(한 줄 답|근거|다르게 볼 점|확인할 것)/gm, (_, b, t) => `${b || ''}<b class="hd">${t}</b>`)}</div>
        ${missLine(m.sources)}${(m.cards || []).map((c) => cardHtml(c, askPrev(i))).join('')}${sourceLine(m.sources)}
        ${m.error ? '' : `<div class="qs"><button data-note="${i}">${m.noted ? '⭐ 노트에 있음' : '☆ 노트에 저장'}</button>${i === askLog.length - 1 ? (m.next || []).map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('') : ''}</div>`}`)).join('')
    : `<div class="card"><b>궁금한 걸 그대로 물어보세요</b><div class="note">종목 이름을 넣으면 시세·실적·공시·뉴스 제목·증권사 의견·수급을 찾아 근거와 함께 답해요. 국내 상장 종목만 돼요.</div><div class="qs" style="margin-top:10px">${EXAMPLES().map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join('')}</div></div>`;
  $('askCtx').innerHTML = askCtx.length ? `이어서 묻는 종목: ${askCtx.map((s) => `<button data-drop="${esc(s.code)}" aria-label="${esc(s.name)} 빼기">${esc(s.name)} ✕</button>`).join('')}` : '';
  $('askClear').hidden = !askLog.length;
  $('noteBox').hidden = !askNotes.length;
  $('noteCount').textContent = askNotes.length;
  $('noteList').innerHTML = askNotes.map((n, i) => `<details class="memo"><summary>${esc(n.q)} <span class="saved">${esc(n.at)}</span></summary><div class="ai" style="margin-top:8px">${mdLite(n.text)}</div><button class="mini" data-delnote="${i}" style="margin-top:8px">노트에서 빼기</button></details>`).join('');
}
function saveAsk() {
  askLog = askLog.slice(-ASK_MAX);
  store.set('askLog', JSON.stringify(askLog.filter((m) => !m.pending)));
  store.set('askCtx', JSON.stringify(askCtx));
}
async function sendAsk(question, fixed) {
  question = String(question || '').trim();
  if (!question || askBusy) return;
  askBusy = true;
  $('askSend').disabled = true;
  $('askInput').value = '';
  const turns = [];
  for (let i = 0; i < askLog.length - 1; i++) if (askLog[i].role === 'user' && askLog[i + 1].role === 'model' && !askLog[i + 1].error) turns.push({ q: askLog[i].text, a: askLog[i + 1].text });
  askLog.push({ role: 'user', text: question });
  const wait = { role: 'model', pending: true, text: '종목을 찾는 중…' };
  askLog.push(wait);
  drawAsk();
  const bottom = () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  bottom();
  let answer;
  try {
    const list = await loadStocks().catch(() => null);
    const watch = getWatch();
    const known = list ? list.items : watch.map((w) => ({ code: w.code, name: w.name }));
    let stocks = fixed || StockMatch.findStocks(question, known, watch.map((w) => w.code));
    const wide = !stocks.length && StockMatch.isWatchQuestion(question);
    if (!stocks.length && !wide) stocks = askCtx; // 종목을 안 적으면 방금 이야기하던 종목으로
    wait.text = stocks.length ? `${stocks.map((s) => s.name).join(', ')}의 시세·실적·뉴스를 찾는 중… (10~30초)` : wide ? '관심종목 전체를 살펴보는 중… (20~40초)' : '답을 쓰는 중…';
    drawAsk();
    const corps = stocks.some((s) => !isEtf(s.code)) ? await dartCorps() : {};
    const data = await callNew('/chat', { question, turns: turns.slice(-3), stocks: stocks.map((s) => ({ ...askItem(s), corp: corpOf(corps, s.code) })), ...(wide ? { watch: watch.map(askItem) } : {}) });
    askCtx = wide ? [] : stocks.map((s) => ({ code: s.code, name: s.name }));
    answer = { role: 'model', text: data.text, next: data.next, cards: data.cards, sources: data.sources, warnings: data.warnings };
  } catch (e) {
    answer = { role: 'model', error: true, text: e.message };
  }
  const at = askLog.indexOf(wait);
  if (at >= 0) askLog[at] = answer; // 기다리는 동안 대화를 지웠으면 버림
  saveAsk();
  askBusy = false;
  $('askSend').disabled = false;
  drawAsk();
  const users = document.querySelectorAll('#askLog .msg.user');
  if (users.length && !$('askView').hidden) users[users.length - 1].scrollIntoView({ behavior: 'smooth', block: 'start' });
}
$('askView').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.q) sendAsk(d.q);
  else if (d.open) { cameFromList = true; location.hash = '#/s/' + d.open; }
  else if (d.drop) { askCtx = askCtx.filter((s) => s.code !== d.drop); saveAsk(); drawAsk(); }
  else if (d.note) {
    const m = askLog[+d.note];
    if (m && !m.noted) {
      m.noted = true;
      askNotes = [{ q: askPrev(+d.note), text: m.text, at: new Date().toLocaleDateString('ko-KR', { timeZone: 'Asia/Seoul' }) }, ...askNotes].slice(0, NOTE_MAX);
      store.set('askNotes', JSON.stringify(askNotes));
      saveAsk(); drawAsk();
    }
  } else if (d.delnote) { askNotes.splice(+d.delnote, 1); store.set('askNotes', JSON.stringify(askNotes)); drawAsk(); }
});
$('askSend').onclick = () => sendAsk($('askInput').value);
$('askInput').addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendAsk($('askInput').value); } });
$('askClear').onclick = () => { if (askBusy) return; askLog = []; askCtx = []; saveAsk(); drawAsk(); };
$('homeAsk').onclick = () => { location.hash = '#/ask'; $('askInput').focus(); };
$('dAsk').onclick = () => { if (!cur) return; askCtx = [{ code: cur.code, name: cur.w.name }]; saveAsk(); location.hash = '#/ask'; };
