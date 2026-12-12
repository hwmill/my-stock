"""코스피·코스닥 전 종목 목록(stocks.json) 만들기 — 종목 이름 검색용.

한국투자증권이 공개한 종목 마스터 파일을 받아 이름·코드·시장만 뽑는다.
레코드 모양은 한국투자 공식 예제(koreainvestment/open-trading-api, stocks_info/kis_kospi_code_mst.py,
kis_kosdaq_code_mst.py)와 같다: 줄 끝 228자(코스피)·222자(코스닥)가 2부, 그 앞이 단축코드(9)·표준코드(12)·한글명.
2부 맨 앞 2자는 그룹코드(ST 주식, EF ETF, EN ETN 등).

GitHub Action(.github/workflows/stocks.yml)이 매주 실행한다. 키·토큰 필요 없음(공개 파일).
직접 실행: python tools/make-stocks.py  → 저장소 맨 위에 stocks.json
"""
import io
import json
import sys
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

BASE = 'https://new.real.download.dws.co.kr/common/master/'
MARKETS = [('kospi_code.mst', 'KOSPI', 228), ('kosdaq_code.mst', 'KOSDAQ', 222)]
OUT = Path(__file__).resolve().parent.parent / 'stocks.json'


def parse(text, market, tail):
    """마스터 파일 글 → [[코드, 이름, 시장, 그룹코드], ...] (공식 예제와 같은 자르기)"""
    rows = []
    for row in text.splitlines(keepends=True):
        if len(row) <= tail:
            continue
        head = row[0:len(row) - tail]
        code = head[0:9].rstrip()
        name = head[21:].strip()
        group = row[-tail:][0:2]
        if code and name:
            rows.append([code, name, market, group])
    return rows


def download(name):
    with urllib.request.urlopen(BASE + name + '.zip', timeout=60) as r:
        data = r.read()
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        return z.read(name).decode('cp949')


def main():
    items = []
    for name, market, tail in MARKETS:
        part = parse(download(name), market, tail)
        if len(part) < 500:  # 형식이 바뀌었거나 받기 실패 → 기존 파일을 지키고 멈춘다
            sys.exit(f'{market} 종목이 {len(part)}개뿐이라 멈춤 (형식 확인 필요)')
        items += part
    items.sort(key=lambda x: x[0])
    kst = datetime.now(timezone(timedelta(hours=9))).strftime('%Y-%m-%d')
    OUT.write_text(json.dumps({'updated': kst, 'items': items}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'stocks.json: {len(items)}개 ({kst})')


if __name__ == '__main__':
    main()
