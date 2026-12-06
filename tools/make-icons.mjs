// 홈 화면 설치 아이콘 PNG를 만든다 (패키지 없이). 어두운 바탕에 오르는 캔들 4개와 주황 추세선.
// 사용: node tools/make-icons.mjs → icons/*.png
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

// 앱 화면 색과 같게: 바탕 --bg, 상승 --up(빨강), 하락 --down(파랑), 추세선 --accent
const BG = [0x0f, 0x17, 0x29];
const UP = [0xff, 0x5b, 0x5b];
const DOWN = [0x4c, 0x9d, 0xff];
const LINE = [0xff, 0xb3, 0x47];

// 캔들: 가운데 x, 몸통 위·아래, 꼬리 위·아래, 색 (전체로는 오른쪽 위로 오름)
const CANDLES = [
  { x: 0.2, top: 0.6, bottom: 0.82, hi: 0.54, lo: 0.88, c: UP },
  { x: 0.4, top: 0.5, bottom: 0.66, hi: 0.44, lo: 0.72, c: DOWN },
  { x: 0.6, top: 0.36, bottom: 0.6, hi: 0.3, lo: 0.66, c: UP },
  { x: 0.8, top: 0.14, bottom: 0.42, hi: 0.08, lo: 0.48, c: UP },
];
const TREND = [[0.1, 0.78], [0.4, 0.6], [0.6, 0.46], [0.9, 0.2]];

/** u, v: 안전 영역 안의 0~1 좌표. 칠할 색 또는 null(바탕) */
function paint(u, v) {
  // 추세선(캔들 위에 그린다): 꺾은선 각 마디까지의 거리
  for (let i = 0; i < TREND.length - 1; i += 1) {
    const [x1, y1] = TREND[i], [x2, y2] = TREND[i + 1];
    const t = Math.max(0, Math.min(1, ((u - x1) * (x2 - x1) + (v - y1) * (y2 - y1)) / ((x2 - x1) ** 2 + (y2 - y1) ** 2)));
    if (Math.hypot(u - (x1 + t * (x2 - x1)), v - (y1 + t * (y2 - y1))) <= 0.028) return LINE;
  }
  for (const k of CANDLES) {
    if (Math.abs(u - k.x) <= 0.07 && v >= k.top && v <= k.bottom) return k.c;
    if (Math.abs(u - k.x) <= 0.016 && v >= k.hi && v <= k.lo) return k.c;
  }
  return null;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
};

/** round: 모서리 둥글게(일반 아이콘), safe: 그림이 들어갈 가운데 비율(마스크 아이콘은 가운데 80%만 보임) */
function icon(size, { round, safe }) {
  const SS = 4; // 4×4 표본으로 가장자리를 부드럽게
  const px = Buffer.alloc(size * (size * 4 + 1));
  const r = round ? size * 0.2 : 0;
  const o = (size - size * safe) / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let sy = 0; sy < SS; sy += 1) for (let sx = 0; sx < SS; sx += 1) {
        const fx = x + (sx + 0.5) / SS, fy = y + (sy + 0.5) / SS;
        const cx = Math.max(r - fx, 0, fx - (size - r)), cy = Math.max(r - fy, 0, fy - (size - r));
        if (cx * cx + cy * cy > r * r) continue;
        const c = paint((fx - o) / (size * safe), (fy - o) / (size * safe)) ?? BG;
        R += c[0]; G += c[1]; B += c[2]; A += 255;
      }
      const n = SS * SS, at = y * (size * 4 + 1) + 1 + x * 4;
      px.set(A ? [Math.round(R * 255 / A), Math.round(G * 255 / A), Math.round(B * 255 / A), Math.round(A / n)] : [0, 0, 0, 0], at);
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 6, 0, 0, 0], 8); // 8비트 RGBA
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', head), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]);
}

const dir = new URL('../icons/', import.meta.url);
mkdirSync(dir, { recursive: true });
writeFileSync(new URL('icon-192.png', dir), icon(192, { round: true, safe: 0.8 }));
writeFileSync(new URL('icon-512.png', dir), icon(512, { round: true, safe: 0.8 }));
writeFileSync(new URL('maskable-512.png', dir), icon(512, { round: false, safe: 0.62 }));
writeFileSync(new URL('apple-touch-icon.png', dir), icon(180, { round: false, safe: 0.72 })); // iOS가 모서리를 깎는다
console.log('icons: icon-192, icon-512, maskable-512, apple-touch-icon');
