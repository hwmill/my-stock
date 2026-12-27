// 홈의 '알림' 칸: 켜고 끄기, 조건 고르기, 시험 알림, 기록. index.html·ask.js의 공용 함수를 쓴다.
// 서버에는 종목과 알림 가격(매수 목표가·매도 목표가·손절가)만 올린다. 매수 평균가·수량은 올리지 않는다.
let alState = null; // GET /alerts 결과
let alMsg = '';
const alOn = () => store.get('alertsOn', '0') === '1';
const alItems = () => getWatch().slice(0, 15).map((w) => ({ code: w.code, name: w.name, market: marketOfCode(w.code), etf: isEtf(w.code), entry: w.entry || 0, target: w.target || 0, stop: w.stop || 0 }));
const AL_LABEL = { price: '내가 정한 매수 목표가 · 매도 목표가 · 손절가에 닿을 때', support: '가까운 지지선에 닿을 때', ma: '20일 · 60일 평균선을 넘거나 내려갈 때', move: '하루에 크게 움직일 때', morning: '평일 아침 8시 30분 요약' };
const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const keyText = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const alTime = (t) => new Date(t).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });

function drawAlerts() {
  const s = alState;
  const box = $('alertsBody');
  $('alertsState').textContent = alOn() ? '켜짐' : '꺼짐';
  if (!s) { box.innerHTML = `<div class="note">${esc(alMsg || '불러오는 중…')}</div>`; return; }
  const msg = alMsg ? `<div class="warnLine" style="margin:10px 0 0">${esc(alMsg)}</div>` : '';
  if (!s.publicKey) {
    box.innerHTML = `${s.keyError ? `<div class="err">${esc(s.keyError)}</div>` : ''}
      <div class="note">처음 한 번, 알림용 키를 만들어 Cloudflare에 넣어야 해요. 키는 이 화면에서만 보이고 저장되지 않아요. 채팅이나 메모에 붙이지 마세요.</div>
      <button id="alKey" class="primary" style="width:100%;margin-top:10px">1. 알림 키 만들어 복사하기</button>
      <div class="note">2. Cloudflare → my-stock → Settings → Variables and Secrets → Add → 종류 Secret, 이름 <b>VAPID_PRIVATE_KEY</b>, 값에 붙여넣기 → Deploy<br>3. 여기로 돌아와 앱을 새로고침</div>${msg}`;
    return;
  }
  const noPrice = !getWatch().some((w) => w.entry || w.target || w.stop);
  box.innerHTML = `<button id="alToggle" class="${alOn() ? '' : 'primary'}" style="width:100%;margin-top:10px">${alOn() ? '이 폰 알림 끄기' : '이 폰에서 알림 켜기'}</button>${msg}
    ${Object.entries(AL_LABEL).map(([k, t]) => `<label class="chk"><input type="checkbox" data-al="${k}" ${s.opts[k] ? 'checked' : ''}> ${t}</label>${k === 'move' ? `<select id="alPct" aria-label="크게 움직임 기준">${[3, 5, 7, 10].map((n) => `<option value="${n}" ${s.opts.movePct === n ? 'selected' : ''}>${n}% 이상</option>`).join('')}</select>` : ''}`).join('')}
    ${s.opts.price && noPrice ? '<div class="note">아직 정한 가격이 없어요. 종목 화면 맨 위 칸에 목표가나 손절가를 적으면 알려 드려요.</div>' : ''}
    ${alOn() ? '<button id="alTest" class="mini" style="margin-top:12px">시험 알림 보내기</button>' : ''}
    <div class="note">장중 5분마다 확인해서 실시간보다 늦어요. 매수·매도 지시가 아니라 조건에 닿은 사실만 알려요. 종목과 정한 가격만 내 Cloudflare에 저장하고, 매수 평균가·수량은 올리지 않아요.</div>
    <div class="note">${s.lastRun ? `마지막 확인 ${alTime(s.lastRun)} · ${esc(s.note)}${s.error ? ` · <span class="err">${esc(s.error)}</span>` : ''}` : '아직 자동 확인 기록이 없어요. 평일 장중인데도 없으면 Cloudflare의 Cron Triggers 설정을 확인하세요.'}</div>
    ${s.log.length ? `<details class="memo"><summary>지난 알림 ${s.log.length}건</summary>${s.log.map((r) => `<div class="news"><b>${esc(r.title)}</b> <span>${alTime(r.at)}</span><br>${esc(r.body).replace(/\n/g, '<br>')}${r.error ? `<br><span class="err">${esc(r.error)}</span>` : ''}</div>`).join('')}</details>` : ''}`;
}
async function loadAlerts() {
  if (!store.get('workerUrl', '') || !store.get('pin', '')) { alMsg = '먼저 아래 설정에 Worker 주소와 PIN을 넣으세요.'; drawAlerts(); return; }
  try {
    alState = await call('/alerts');
    alMsg = '';
    if (alOn() && alState.publicKey) {
      // 권한을 껐거나 등록이 사라졌으면 화면 표시를 맞춤
      const sub = await currentSub();
      if (!sub || Notification.permission !== 'granted') { store.set('alertsOn', '0'); alMsg = '이 폰의 알림 등록이 풀려 있어요. 다시 켜 주세요.'; }
      else if (!sameKey(sub, alState.publicKey)) await subscribe();
      else await syncAlerts(sub); // 서버에서 지워졌을 수도 있어 등록도 같이 다시 보냄
    }
  } catch (e) {
    alMsg = /없는 주소/.test(e.message) ? OLD_WORKER : e.message;
  }
  drawAlerts();
}
const currentSub = async () => { const r = 'serviceWorker' in navigator && (await navigator.serviceWorker.getRegistration()); return r && r.pushManager ? r.pushManager.getSubscription() : null; };
const sameKey = (sub, key) => !sub.options || !sub.options.applicationServerKey || keyText(sub.options.applicationServerKey) === key;
async function subscribe() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) throw new Error('이 브라우저는 알림을 지원하지 않아요. 홈 화면에 설치한 앱(아이폰) 또는 Chrome(안드로이드)에서 열어 주세요.');
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('알림이 막혀 있어요. 폰 설정에서 이 앱(또는 Chrome)의 알림을 허용해 주세요.');
  await loadStocks().catch(() => null);
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  const old = sub && !sameKey(sub, alState.publicKey) ? sub.endpoint : '';
  if (old) { await sub.unsubscribe(); sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(alState.publicKey) });
  await saveAlerts({ sub: sub.toJSON(), items: alItems(), ...(old ? { off: old } : {}) });
  store.set('alertsOn', '1');
}
const saveAlerts = (body) => call('/alerts', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

// 관심종목·목표가가 바뀌면 서버의 알림 조건도 맞춤 (알림을 켠 폰에서만)
async function syncAlerts(sub) {
  if (!alOn()) return;
  await loadStocks().catch(() => null);
  const items = alItems();
  const same = JSON.stringify(items) === JSON.stringify((alState && alState.items) || []);
  if (same && !(sub && !alState.devices)) return;
  await saveAlerts({ items, ...(sub ? { sub: sub.toJSON() } : {}) });
  if (alState) alState.items = items;
}
let alTimer = null;
function alertsChanged() {
  clearTimeout(alTimer);
  if (alOn()) alTimer = setTimeout(() => syncAlerts().catch((e) => { alMsg = `알림 조건을 못 올렸어요: ${e.message}`; drawAlerts(); }), 1500);
}

$('alertsBox').addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  b.disabled = true;
  alMsg = '';
  try {
    if (b.id === 'alKey') {
      const k = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).privateKey);
      await navigator.clipboard.writeText(`${k.d}.${k.x}.${k.y}`);
      alMsg = '키를 복사했어요. 바로 Cloudflare에 붙여넣으세요. 다시 누르면 새 키로 바뀌어요.';
    } else if (b.id === 'alToggle') {
      if (alOn()) {
        const sub = await currentSub();
        if (sub) { await saveAlerts({ off: sub.endpoint }); await sub.unsubscribe(); }
        store.set('alertsOn', '0');
      } else {
        await subscribe();
        alMsg = '켰어요. 아래 "시험 알림 보내기"로 확인해 보세요.';
      }
    } else if (b.id === 'alTest') {
      await call('/alerts/test', { method: 'POST' });
      alMsg = '보냈어요. 몇 초 안에 알림이 와야 해요.';
    }
  } catch (err) { alMsg = err.message; }
  drawAlerts();
});
$('alertsBox').addEventListener('change', async (e) => {
  const k = e.target.dataset && e.target.dataset.al;
  const opts = k ? { [k]: e.target.checked } : e.target.id === 'alPct' ? { movePct: +e.target.value } : null;
  if (!opts || !alState) return;
  alMsg = '';
  try { alState.opts = (await saveAlerts({ opts })).opts; } catch (err) { alMsg = `저장하지 못했어요: ${err.message}`; }
  drawAlerts();
});
$('alertsBox').addEventListener('toggle', (e) => { if (e.target === $('alertsBox') && e.target.open) loadAlerts(); }, true);
