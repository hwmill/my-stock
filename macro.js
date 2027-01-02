// 시황 화면(#/macro): 유튜브 영상(또는 붙여넣은 글) 요약 + 실제 유가·금리·환율 → 구간별 시나리오와 종목별 의견.
// index.html의 공용 함수(call, esc, fmt …)와 ask.js의 callNew · askItem · dayText를 쓴다.
// 영상 요약과 전망은 이 폰(localStorage)에만 저장. AI에는 종목과 보유 여부만 보내고 매수가·수량은 보내지 않는다.
const OUTLOOK_DAYS = 7; // 목록·상세 화면에는 이 날짜까지만 보여 줌 (오래된 시황은 판단을 흐림)
const STANCE_CLASS = { 보류: 'avoid', 관망: '', '검토 가능': 'ok' };
let macroData = loadJson('macro');     // { at, items }
let macroVideo = loadJson('macroVideo'); // { at, video }
let outlook = loadJson('outlook');     // Worker /outlook 답
let macroBusy = '', macroError = '', macroLoadError = '';

const outlookOf = (code) => (outlook && Date.now() - new Date(outlook.at).getTime() < OUTLOOK_DAYS * 86400e3 ? outlook.stocks.find((x) => x.code === code) : null);
const stanceTag = (s) => `<span class="tag ${STANCE_CLASS[s.stance] || ''}">${esc(s.stance)}</span>`;
// 목록 카드 한 줄
function outlookLine(code) {
  const s = outlookOf(code);
  return s ? `<div class="why">📺 시황 반영 ${stanceTag(s)} <span>${esc(dayText(kstDay(outlook.at)))} 기준</span></div>` : '';
}
const kstDay = (iso) => new Date(new Date(iso).getTime() + 9 * 3600e3).toISOString().slice(0, 10).replace(/-/g, '');
// 상세 화면 칸
function renderOutlookBox() {
  const s = cur && outlookOf(cur.code);
  $('outlookBox').hidden = !s;
  if (!s) return;
  $('outlookBox').innerHTML = `<div class="row1"><b>📺 영상 · 시황을 반영한 의견</b>${stanceTag(s)}</div>
    <div style="margin-top:6px;font-size:14px;line-height:1.55">${esc(s.why)}</div>${s.check ? `<div class="note">확인할 것: ${esc(s.check)}</div>` : ''}
    <div class="note">${timeText(outlook.at)} 기준 · 위 점수에는 넣지 않은 참고 의견 · <a href="#/macro" style="color:#a9c4ff">시나리오 보기</a></div>`;
}

const chgText = (x, k, label) => (x[k] === null || x[k] === undefined ? '' : `${label} <b class="${cls(x[k])}">${x[k] > 0 ? '+' : ''}${x[k]}${x.chgUnit}</b>`);
function macroCard() {
  const head = `<div class="row1"><b>🌍 실제 지표</b><button class="mini" data-act="macro" ${macroBusy ? 'disabled' : ''}>다시</button></div>`;
  const err = macroLoadError ? `<div class="err" style="margin-top:8px">${esc(macroLoadError)}</div>` : '';
  if (!macroData) return `<div class="card">${head}${err || '<div class="note">불러오는 중…</div>'}</div>`;
  return `<div class="card">${head}${err}<div class="tiles two">${macroData.items.map((x) => `<div class="tile"><span>${esc(x.name)}</span>${x.error ? `<b>-</b><span>${esc(x.error)}</span>` : `<b>${esc(x.text)}</b><span>${[chgText(x, 'chg1', '하루'), chgText(x, 'chg5', '5일')].filter(Boolean).join(' · ')}</span><span>${dayText(x.d)} 값</span>`}</div>`).join('')}</div>
    <div class="note">야후 파이낸스 · 날짜는 그 시장 현지 기준 · 빨강은 오름, 파랑은 내림</div></div>`;
}
function inputCard() {
  return `<div class="card"><b>📺 영상 반영하기</b>
    <textarea id="macroInput" maxlength="12000" style="min-height:72px;margin-top:8px;font-family:inherit;font-size:14px" placeholder="유튜브 주소를 붙여넣으세요. 안 되면 영상 내용 글을 그대로 붙여넣어도 돼요" ${macroBusy ? 'disabled' : ''}></textarea>
    <button class="primary" data-act="read" style="width:100%;margin-top:8px" ${macroBusy ? 'disabled' : ''}>${macroBusy ? esc(macroBusy) : '읽고 내 종목 전망 내기'}</button>
    ${macroError ? `<div class="err" style="margin-top:8px">${esc(macroError)}</div>` : ''}
    <div class="note">1~2분 걸려요. 화면을 켜 두세요. 무료 AI로 보내므로 투자 금액은 적지 마세요.</div></div>`;
}
function videoCard() {
  if (!macroVideo) return '';
  const v = macroVideo.video;
  const title = esc(v.title || (v.from === 'video' ? '유튜브 영상' : '붙여넣은 글'));
  const fits = outlook && outlook.videoAt === macroVideo.at;
  return `<div class="card"><div class="note" style="margin:0">${v.from === 'video' ? '영상을 AI가 읽고 정리' : '붙여넣은 글을 AI가 정리'} · 촬영일 ${dayText(v.shot) || '모름'}${v.channel ? ` · ${esc(v.channel)}` : ''}</div>
    <div class="name" style="margin-top:4px;line-height:1.45">${v.id ? `<a href="https://www.youtube.com/watch?v=${esc(v.id)}" target="_blank" rel="noopener" style="color:inherit">${title}</a>` : title}</div>
    <ul class="opWhy">${v.points.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>
    ${fits && outlook.claims.length ? `<table class="mdt"><tr><td>지표</td><td>영상</td><td>실제</td></tr>${outlook.claims.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.said)}</td><td>${c.real ? `${esc(c.real)} (${dayText(c.d)}) ${c.off ? '⚠ 다름' : '✓ 비슷'}` : '못 가져옴'}</td></tr>`).join('')}</table>` : ''}
    ${v.stocks.length ? `<details class="fold"><summary>영상이 말한 종목</summary>${v.stocks.map((s) => `<div class="news"><b>${esc(s.name)}</b> ${esc(s.say)}</div>`).join('')}</details>` : ''}
    ${v.weak ? `<div class="note">틀릴 수 있는 경우: ${esc(v.weak)}</div>` : ''}</div>`;
}
function outlookCards() {
  if (!macroVideo) return '';
  const again = `<button class="mini" data-act="again" ${macroBusy ? 'disabled' : ''}>전망 다시</button>`;
  if (!outlook || outlook.videoAt !== macroVideo.at) return macroBusy ? '' : `<div class="card"><div class="row1"><b>아직 이 영상으로 낸 전망이 없어요</b>${again}</div></div>`;
  const z = outlook.zones;
  return `<div class="card"><div class="row1"><b>🧭 지금 판단</b>${again}</div>
      <div class="note" style="margin-top:4px">${timeText(outlook.at)} 기준</div>
      ${outlook.notes.concat(outlook.warnings).map((x) => `<div class="warnLine" style="margin:8px 0 0">${esc(x)}</div>`).join('')}
      <div class="verdict">${esc(outlook.now)}</div>
      ${outlook.against ? `<div class="note">틀릴 수 있는 이유: ${esc(outlook.against)}</div>` : ''}</div>
    ${z ? `<div class="card"><b>${esc(z.name)} 구간별 시나리오</b><div class="note" style="margin-top:4px">${z.value ? `지금 ${esc(z.value)} (${dayText(z.d)})` : '실제 값을 가져오지 못해 지금 구간을 표시하지 못했어요'} · 기준선은 영상이 제시한 값</div>
      ${z.rows.map((r) => `<div class="zone${r.now ? ' now' : ''}"><div><b>${esc(r.range)}</b>${r.now ? '<span class="tag pick">지금</span>' : ''}</div>${r.mark ? `<div class="note" style="margin:2px 0 0">영상: ${esc(r.mark)}</div>` : ''}${r.view ? `<div>${esc(r.view)}</div>` : ''}${r.plan ? `<div><b>진입</b> ${esc(r.plan)}</div>` : ''}</div>`).join('')}</div>` : ''}
    <div class="card"><b>내 종목 전망</b><div class="note" style="margin-top:4px">보류 = 새로 들어가지 않고 기다림 · 관망 = 조건이 오는지 지켜봄 · 검토 가능 = 지지 확인 뒤 소액 검토</div>
      ${outlook.stocks.map((s) => `<div class="chg"><div class="row1"><button class="link" data-open="${esc(s.code)}">${esc(s.name)}</button><span>${stanceTag(s)}</span></div>
        <div class="note" style="margin:3px 0 0">시황 영향 ${esc(s.effect)} · 차트 점수 <b class="g-${esc(s.grade)}">${s.total}</b></div>
        <div style="font-size:14px;line-height:1.55;margin-top:4px">${esc(s.why)}</div>${s.check ? `<div class="note" style="margin-top:3px">확인할 것: ${esc(s.check)}</div>` : ''}</div>`).join('')}</div>`;
}
function drawMacro() {
  const typed = $('macroInput') ? $('macroInput').value : '';
  $('macroBody').innerHTML = macroCard() + inputCard() + outlookCards() + videoCard();
  $('macroInput').value = typed;
}

async function loadMacroData(force) {
  if (!force && macroData && Date.now() - new Date(macroData.at).getTime() < 10 * 60e3) return;
  macroLoadError = '';
  try {
    macroData = await call('/macro');
    store.set('macro', JSON.stringify(macroData));
  } catch (e) {
    macroLoadError = /없는 주소/.test(e.message) ? OLD_WORKER : e.message;
  }
  drawMacro();
}
async function makeOutlook() {
  await loadStocks().catch(() => null);
  const data = await callNew('/outlook', { video: macroVideo.video, items: getWatch().slice(0, 15).map(askItem) });
  const { sent, ...keep } = data; // 보낸 글은 길어서 저장하지 않음
  outlook = { ...keep, videoAt: macroVideo.at };
  store.set('outlook', JSON.stringify(outlook));
  macroData = data.macro;
  store.set('macro', JSON.stringify(macroData));
}
async function runMacro(input) {
  if (macroBusy) return;
  macroError = '';
  try {
    if (input !== undefined) {
      if (!input.trim()) throw new Error('유튜브 주소나 영상 내용을 넣어 주세요');
      macroBusy = '영상을 읽는 중… (최대 1분)';
      drawMacro();
      const d = await callNew('/video', { input });
      macroVideo = { at: d.at, video: d.video };
      store.set('macroVideo', JSON.stringify(macroVideo));
      $('macroInput').value = '';
    }
    macroBusy = '내 종목과 지표를 맞춰 보는 중… (20~40초)';
    drawMacro();
    await makeOutlook();
  } catch (e) {
    macroError = /failed to fetch|load failed|networkerror/i.test(e.message) ? '연결이 끊겼어요. 화면을 켜 둔 채 다시 눌러 주세요.' : e.message;
  } finally {
    macroBusy = '';
    drawMacro();
    render();
    if (cur) renderOutlookBox();
  }
}
function openMacro() { drawMacro(); loadMacroData(); }
$('macroView').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.open) { cameFromList = true; location.hash = '#/s/' + b.dataset.open; }
  else if (b.dataset.act === 'macro') loadMacroData(true);
  else if (b.dataset.act === 'read') runMacro($('macroInput').value);
  else if (b.dataset.act === 'again') runMacro();
});
