// 질문 글에서 종목 찾기 (화면·테스트 공용, 순수 함수). 전 종목 목록(stocks.json)의 이름·코드와 비교한다.
(function (root) {
  const compact = (t) => String(t).toLowerCase().replace(/\s+/g, '');
  const reEsc = (c) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // 흔히 줄여 부르는 이름 → 종목코드
  const ALIAS = { 삼전: '005930', 하이닉스: '000660', 하닉: '000660', 네이버: '035420', 현대자동차: '005380', 엘지전자: '066570', 포스코홀딩스: '005490', 포스코: '005490', 한전: '015760', 삼바: '207940', 엔솔: '373220' };
  // 일상어와 같은 두 글자 종목명: 관심종목에 있을 때만 종목으로 봄
  const COMMON = new Set(['대상', '전방', '동양', '진도', '나노', '레몬', '노을', '영광', '대교', '태양', '유신', '진영', '배럴', '핑거', '테스', '동서', '동방', '남성', '성우', '선진', '원준', '서남', '캐리', '레이']);
  const PARTICLE = /^(은|는|이|가|을|를|의|와|과|도|랑|이랑|하고|만|에|에서|보다|한테|주가|주식|실적|뉴스|공시|차트|왜|어때|요즘|오늘|지금|최근|vs)/;

  // 이름을 질문에서 찾음. 띄어쓰기 차이는 허용하되 낱말 중간에서 시작하면 안 됨
  function locate(text, key) {
    const re = new RegExp([...key].map(reEsc).join('\\s*'), 'g');
    for (const m of text.matchAll(re)) {
      const before = text[m.index - 1];
      if (before && /[0-9a-z가-힣]/.test(before)) continue;
      if (/\s\S$/.test(m[0])) continue; // "삼성전자 우량해?"를 삼성전자우로 읽지 않게
      const after = text.slice(m.index + m[0].length);
      if (/^[a-z0-9]/.test(after) && /[a-z0-9]$/.test(key)) continue; // LG가 LGD에 걸리지 않게
      if (key.length <= 2 && after && !/^[^0-9a-z가-힣]/.test(after) && !PARTICLE.test(after)) continue;
      return { at: m.index, len: m[0].length };
    }
    return null;
  }

  // list: [{code,name,market,etf}], watchCodes: 내 관심종목 코드 → 질문에 나온 순서대로 최대 max개
  function findStocks(question, list, watchCodes, max = 3) {
    let text = String(question).toLowerCase();
    const mine = new Set(watchCodes || []);
    const byCode = new Map(list.map((s) => [s.code, s]));
    const hits = [];
    const take = (s, pos) => {
      if (!hits.some((h) => h.s.code === s.code)) hits.push({ s, at: pos.at });
      text = text.slice(0, pos.at) + '\u0001'.repeat(pos.len) + text.slice(pos.at + pos.len); // 자리 유지
    };
    for (const m of String(question).toUpperCase().matchAll(/(?<![0-9A-Z])[0-9][0-9A-Z]{5}(?![0-9A-Z])/g)) {
      const s = byCode.get(m[0]);
      if (s) take(s, { at: m.index, len: 6 });
    }
    const flat = compact(question);
    const names = list
      .map((s) => ({ s, key: compact(s.name) }))
      .concat(Object.entries(ALIAS).filter(([, c]) => byCode.has(c)).map(([key, c]) => ({ s: byCode.get(c), key })))
      .filter(({ s, key }) => key.length >= 2 && flat.includes(key) && (!COMMON.has(key) || mine.has(s.code)))
      .sort((a, b) => b.key.length - a.key.length);
    for (const { s, key } of names) {
      const pos = locate(text, key);
      if (pos) take(s, pos);
    }
    // 관심종목은 이름 일부(3글자 이상)만 써도 찾음. 여러 종목에 걸리면 넣지 않음
    if (!hits.length) {
      const words = text.split(/[^0-9a-z가-힣&]+/).map((w) => w.replace(/(이랑|하고|에서|은|는|이|가|을|를|의|와|과|도|랑|만)$/, '')).filter((w) => w.length >= 3);
      for (const w of words) {
        const c = list.filter((s) => mine.has(s.code) && compact(s.name).includes(w));
        if (c.length === 1) take(c[0], { at: text.indexOf(w), len: w.length });
      }
    }
    return hits.sort((a, b) => a.at - b.at).slice(0, max).map((h) => h.s);
  }

  // 관심종목 전체·시장을 묻는 질문인지
  const isWatchQuestion = (q) => /내\s*종목|관심\s*종목|보유\s*종목|시장|코스피|코스닥|증시|브리핑/.test(q);

  root.StockMatch = { findStocks, isWatchQuestion };
})(typeof window === 'undefined' ? globalThis : window);
