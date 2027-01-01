// 예상 범위 (화면·테스트 공용, 순수 함수). 최근 60거래일의 하루 등락 폭이 이어진다고 볼 때 10번 중 8번꼴로 드는 가격 폭.
// 오를지 내릴지는 말하지 않는다. 계산식은 2024-07~2026-11 과거 시험에 쓴 것과 같다.
(function (root) {
  const N = 60;         // 등락률 개수 (일봉 61개 필요)
  const Z = 1.2816;     // 정규분포 가운데 80%
  const HORIZONS = [1, 5, 20]; // 거래일

  // bars: 일봉(오래된 순, { t, c }), price: 지금 가격, live: 마지막 봉이 아직 끝나지 않았는지(장중)
  // → { price, sigma, at(거래일 수) → { lo, hi } } 또는 null(일봉 부족)
  function expectedRange(bars, price, live) {
    const done = (live ? bars.slice(0, -1) : bars).map((b) => b.c).slice(-(N + 1));
    if (done.length < N + 1 || !(price > 0) || done.some((c) => !(c > 0))) return null;
    const r = done.slice(1).map((c, i) => Math.log(c / done[i]));
    const mean = r.reduce((a, x) => a + x, 0) / N;
    const sigma = Math.sqrt(r.reduce((a, x) => a + (x - mean) ** 2, 0) / N);
    return { price, sigma, at: (days) => { const k = Math.exp(Z * sigma * Math.sqrt(days)); return { lo: price / k, hi: price * k }; } };
  }

  // 마지막 봉 뒤 평일 n개의 시각(초). 공휴일은 모르므로 그래프 자리만 잡는 용도
  function nextWeekdays(t, n) {
    const out = [];
    while (out.length < n) { t += 86400; if (![0, 6].includes(new Date(t * 1000).getUTCDay())) out.push(t); }
    return out;
  }

  root.StockRange = { expectedRange, nextWeekdays, HORIZONS, N };
})(typeof window === 'undefined' ? globalThis : window);
