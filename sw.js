// 설치 앱용 서비스워커. 같은 주소의 화면 파일만 네트워크 우선으로 받고 끊기면 마지막 화면을 쓴다. 시세·AI 요청(Worker, 다른 주소)은 건드리지 않는다.
const CACHE = 'stock-v1';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

// 폰 알림: Worker가 보낸 { title, body, url, tag }를 보여 주고, 누르면 그 종목 화면을 연다
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(m.title || '주식 앱 알림', { body: m.body || '', tag: m.tag, icon: 'icons/icon-192.png', data: { url: m.url || '#' } }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((list) => (list.length ? list[0].navigate(url).then((c) => c && c.focus()) : self.clients.openWindow(url))));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit ?? Response.error())),
  );
});
