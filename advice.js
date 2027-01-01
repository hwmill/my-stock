// AI 의견 읽기 (화면·테스트 공용, 순수 함수). Worker가 준 AI 글에서 추천·매수·매도·손절 값을 뽑고, 목록 정렬과 다시 물을 때를 정한다.
(function (root) {
  const clean = (l) => String(l).replace(/^[\s*#■•▪-]+/, '').replace(/\*\*/g, '').trim();
  const wonIn = (s) => { const m = String(s).match(/(\d{1,3}(?:,\d{3})+|\d+)\s*원/); return m ? Number(m[1].replace(/,/g, '')) : 0; };

  // AI 추천 글 → { picks: [{ code, buy, stop, sell, why }], avoid: [{ code, why }] } (적힌 순서 그대로)
  function parseRecommend(text, stocks) {
    const names = [...stocks].sort((a, b) => b.name.length - a.name.length); // 긴 이름부터 (LG전자 · LG전자우)
    const picks = [], avoid = [];
    let part = '', now = null;
    for (const raw of String(text || '').split('\n')) {
      let l = clean(raw);
      const h = l.match(/^(추천 종목|지금은 피할 종목)\s*:?\s*/);
      if (h) { part = h[1] === '추천 종목' ? 'pick' : 'avoid'; now = null; l = clean(l.slice(h[0].length)); }
      if (!l || !part) continue;
      const s = names.find((x) => l.startsWith(x.name));
      if (s) {
        const rest = l.slice(s.name.length);
        if (part === 'pick') { now = { code: s.code, buy: 0, stop: 0, sell: 0, why: '' }; if (!picks.some((p) => p.code === s.code)) picks.push(now); }
        else if (!picks.some((p) => p.code === s.code) && !avoid.some((p) => p.code === s.code)) avoid.push({ code: s.code, why: (rest.match(/[—–:-]\s*(.+)$/) || [])[1] || '' });
        continue;
      }
      if (part !== 'pick' || !now) continue;
      if (/^매수/.test(l)) now.buy = wonIn(l);
      else if (/^손절/.test(l)) now.stop = wonIn(l);
      else if (/^매도/.test(l)) now.sell = wonIn(l);
      const why = l.match(/추천 이유\s*:?\s*(.+)$/);
      if (why) now.why = why[1].trim();
    }
    return { picks, avoid };
  }

  // 상세 화면 '매수·매도·손절가' 답 → 구역별 글. 결론이 없으면 null(화면은 전체 글을 그대로 보여 줌)
  const SECTIONS = ['결론', '매수 추천가', '매도 추천가', '손절 기준', '판단 근거', '반대 근거'];
  function parseOpinion(text) {
    const out = {};
    let key = '';
    for (const raw of String(text || '').split('\n')) {
      const l = clean(raw);
      if (/투자 판단과 책임은 본인에게/.test(l)) { key = ''; continue; }
      const h = SECTIONS.find((s) => l.startsWith(s));
      if (h && !out[h]) { key = h; out[h] = []; const rest = l.slice(h.length).replace(/^\s*:?\s*/, ''); if (rest) out[h].push(rest); continue; }
      if (key && l) out[key].push(l);
    }
    if (!out['결론'] || !out['결론'].length) return null;
    const buyText = (out['매수 추천가'] || []).join(' ');
    return { verdict: out['결론'].join(' '), why: out['판단 근거'] || [], but: out['반대 근거'] || [], noBuy: /권하지\s*않/.test(buyText) };
  }

  // 점수표에서 제일 좋은 칸과 제일 아쉬운 칸
  function highlights(parts) {
    const s = [...(parts || [])].sort((a, b) => b.score - a.score);
    return s.length < 2 ? null : { best: s[0], worst: s[s.length - 1] };
  }

  // 목록 순서. rec: AI 추천 → 점수 높은 순 → 피할 종목 → 점수 없음 / own: 보유 종목 먼저, 그 안에서는 rec / my: 내가 정한 순서
  function sortWatch(watch, advice, mode) {
    if (mode === 'my') return [...watch];
    const a = advice || { scores: [], picks: [], avoid: [] };
    const rank = (w) => {
      const i = a.picks.findIndex((p) => p.code === w.code);
      const s = a.scores.find((x) => x.code === w.code);
      const group = i >= 0 ? 0 : a.avoid.some((p) => p.code === w.code) ? 2 : s ? 1 : 3;
      return [mode === 'own' && !(w.buy > 0) ? 1 : 0, group, i >= 0 ? i : -(s ? s.total : 0)];
    };
    return watch.map((w, i) => ({ w, r: [...rank(w), i] })).sort((x, y) => { for (let k = 0; k < 4; k++) if (x.r[k] !== y.r[k]) return x.r[k] - y.r[k]; return 0; }).map((x) => x.w);
  }

  // 마지막으로 시작된 장 구간(평일 09:00 장중 · 15:30 마감). 공휴일은 모름
  function session(ms) {
    let d = new Date(ms + 9 * 3600e3); // KST를 UTC인 척
    const min = d.getUTCHours() * 60 + d.getUTCMinutes(), week = (x) => ![0, 6].includes(x.getUTCDay());
    const day = (x) => x.toISOString().slice(0, 10);
    if (week(d) && min >= 930) return day(d) + ' 마감';
    if (week(d) && min >= 540) return day(d) + ' 장중';
    do d = new Date(d.getTime() - 86400e3); while (!week(d));
    return day(d) + ' 마감';
  }
  // 다시 물어야 하나: 장이 새로 열리거나 닫혔을 때, 장중에는 1시간마다 (무료 AI 한도를 아낌)
  function isStale(at, now) {
    const s = session(now);
    return !at || session(at) !== s || (s.endsWith('장중') && now - at > 3600e3);
  }

  root.StockAdvice = { parseRecommend, parseOpinion, highlights, sortWatch, session, isStale };
})(typeof window === 'undefined' ? globalThis : window);
