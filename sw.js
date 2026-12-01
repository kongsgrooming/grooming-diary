/* 미용로그 — 오프라인 캐시 서비스 워커
   · HTML · JS · CSS · manifest 는 Network-First:
     온라인일 때는 항상 네트워크에서 새 파일을 받아 캐시를 갱신한 뒤 그 파일을 쓴다.
     (그래서 새 버전을 배포하면 앱을 다시 열었을 때 바로 새 JS/CSS가 실행된다)
   · 글꼴(.ttf)과 이미지(.png/.jpg/.svg/.webp)만 Cache-First로 빠르게 재사용한다.
   · 주소에 붙은 ?v=... 쿼리는 캐시를 찾을 때 무시(ignoreSearch)하고,
     캐시에는 쿼리 없는 주소로 저장해 버전이 올라가도 같은 파일 하나만 남긴다. */
const CACHE_NAME = 'miyonglog-v1.3.8';
const ASSETS = [
  './',
  './index.html',
  './css/styles.css',
  './fonts/Ownglyph_Malangaeul.ttf',
  './fonts/LICENSE-Ownglyph.txt',
  './js/util.js',
  './js/db.js',
  './js/camera.js',
  './js/compare.js',
  './js/timer.js',
  './js/portfolio.js',
  './js/app.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
  './icons/logo-dog.png'
];

/* 네트워크 우선으로 다룰 요청인지 (HTML · JS · CSS · manifest · 페이지 이동) */
function isFreshFirst(req, url) {
  if (req.mode === 'navigate') return true;
  const path = url.pathname.toLowerCase();
  if (path.endsWith('/')) return true;
  return /\.(?:html|js|css|webmanifest)$/.test(path);
}

/* 캐시에 넣고 찾을 때 쓰는 주소 — 쿼리(?v=...)를 뗀 주소 */
function cacheKey(url) {
  return url.origin + url.pathname;
}

/* 설치: 캐시를 새 이름으로 새로 받는다. HTTP 캐시에 남은 옛 파일을 쓰지 않도록
   cache: 'reload' 로 네트워크에서 직접 받아 저장한다. */
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => Promise.all(ASSETS.map((asset) => {
        const url = new URL(asset, self.registration.scope);
        return fetch(new Request(url.href, { cache: 'reload' }))
          .then((res) => {
            if (res && res.ok) return cache.put(cacheKey(url), res);
            return null;
          })
          .catch(() => null);
      })))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isFreshFirst(req, url)) {
    event.respondWith(networkFirst(req, url));
    return;
  }

  event.respondWith(cacheFirst(req));
});

/* Network-First — 온라인이면 네트워크 파일을 먼저 쓰고 캐시를 갱신한다.
   offline/실패일 때만 캐시(쿼리 무시)로 되돌아간다. */
function networkFirst(req, url) {
  const key = cacheKey(url);
  return fetch(req, { cache: 'no-cache' })
    .then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME)
          .then((cache) => cache.put(key, copy))
          .catch(() => {});
      }
      return res;
    })
    .catch(() => caches.match(key, { ignoreSearch: true })
      .then((cached) => {
        if (cached) return cached;
        if (req.mode === 'navigate') {
          return caches.match('./index.html', { ignoreSearch: true })
            .then((home) => home || caches.match(cacheKey(new URL('./', self.registration.scope)), { ignoreSearch: true }));
        }
        return undefined;
      })
      .then((res) => res || Response.error()));
}

/* Cache-First — 글꼴·이미지는 캐시를 먼저 쓰고, 없을 때만 받아서 저장한다. */
function cacheFirst(req) {
  return caches.match(req, { ignoreSearch: true }).then((cached) => {
    if (cached) return cached;
    return fetch(req).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME)
          .then((cache) => cache.put(cacheKey(new URL(req.url)), copy))
          .catch(() => {});
      }
      return res;
    }).catch(() => Response.error());
  });
}
