// BK Games service worker. It makes the app installable and lets BK Derby,
// BK Underground, BK BMX, and BK Slalom run without a network: their points,
// races, and fights stay on the device, so cached pages, scripts, and art are
// all they need.
//
// Two caches:
// - Pages: the HTML of the app's pages and the /_next files they load, for
//   one build. A page is stored only together with its files, so a cached
//   page always opens offline. The app registers this script as
//   /sw.js?v=<build>, so each deploy installs a fresh worker that caches its
//   own build and deletes the previous build's cache.
// - Assets: game art and audio, loaded by fixed URLs.
//   They outlive deploys; each new worker revalidates them with conditional
//   requests, so unchanged files are not downloaded again.
//
// Only page loads, /_next files, and game assets are handled here. Other
// requests (API routes, analytics, other origins, React Server Component
// fetches) go to the network untouched. When a client-side navigation fails
// offline, Next.js falls back to a full page load, which this worker answers
// from the pages cache.

const BUILD_VERSION =
  new URL(self.location.href).searchParams.get("v") || "unversioned";
const CACHE_PREFIX = "bk-games-";
const PAGES_CACHE = `${CACHE_PREFIX}pages-${BUILD_VERSION}`;
const ASSETS_CACHE = `${CACHE_PREFIX}assets`;

// Pages cached at install. Offline, a page that was never cached opens the
// first one instead. Each must answer 200: a redirected page fails the
// install. Blackjack and baccarat are hidden for now and next.config.ts
// redirects them to the lobby, so neither their pages nor the card faces are
// cached. BK BMX and BK Slalom draw everything on their canvases and make
// their sound on the device, so their pages and the build files they load
// (their fonts included) are all they need.
const SHELL_PAGES = [
  "/",
  "/racing/bk-derby",
  "/underground",
  "/bmx",
  "/slalom",
];

// The flag beside every BK Underground fighter's name.
const UNDERGROUND_FLAGS = [
  "br", "ca", "cn", "de", "fi", "fr", "gb", "ie", "in", "is", "it",
  "jm", "jp", "ke", "kr", "mn", "mx", "ph", "th", "tr", "us", "vn",
].map((code) => `/underground/flags/${code}.svg`);

// The art and audio BK Derby loads and BK Underground's flags, cached at
// install.
const SHELL_ASSETS = [
  "/racing/audio/william-tell-overture-remix.mp3",
  "/racing/generated-reference-style/track-straight-middle.png",
  "/racing/generated-reference-style/horse-01-red-gallop-7f.png",
  "/racing/generated-reference-style/horse-02-orange-gallop-7f.png",
  "/racing/generated-reference-style/horse-03-blue-gallop-7f.png",
  "/racing/generated-reference-style/horse-04-yellow-gallop-7f.png",
  "/racing/generated-reference-style/horse-05-purple-gallop-7f.png",
  "/racing/generated-reference-style/horse-06-green-gallop-7f.png",
  ...UNDERGROUND_FLAGS,
];

// Other racing, card, and BK Underground assets are cached the first time
// they load.
const ASSET_PATTERN =
  /^\/(?:racing|cards|underground)\/.+\.(?:png|jpe?g|webp|gif|svg|mp3|m4a|ogg|wav)$/i;

// How long a page load waits for the network before the cached copy opens.
const NAVIGATION_TIMEOUT_MS = 3000;

const pendingDownloads = new Map();

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      await cacheShellPages();
      await refreshShellAssets();
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const cacheNames = await caches.keys();

      await Promise.all(
        cacheNames
          .filter(
            (name) =>
              name.startsWith(CACHE_PREFIX) &&
              name !== PAGES_CACHE &&
              name !== ASSETS_CACHE,
          )
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;

  if (request.method !== "GET") {
    return;
  }

  // DevTools can issue this combination, which fetch() refuses.
  if (request.cache === "only-if-cached" && request.mode !== "same-origin") {
    return;
  }

  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(handleNavigation(event, url));
    return;
  }

  if (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname === "/_next/image"
  ) {
    event.respondWith(cacheFirst(event, request, PAGES_CACHE));
    return;
  }

  if (ASSET_PATTERN.test(url.pathname)) {
    event.respondWith(
      request.headers.has("range")
        ? handleRangeRequest(event, request)
        : cacheFirst(event, request, ASSETS_CACHE),
    );
  }
});

// Network first, so an online app always opens the latest build; the cached
// copy answers when the network fails or is too slow.
async function handleNavigation(event, url) {
  const network = fetch(event.request).then((response) => {
    if (isCacheablePage(response)) {
      event.waitUntil(cachePageInBackground(url.pathname, response.clone()));
    }

    return response;
  });

  // Keep the worker alive until the fresh page is cached, even when the
  // cached copy answered first.
  event.waitUntil(network.catch(() => undefined));

  try {
    return await withTimeout(network, NAVIGATION_TIMEOUT_MS);
  } catch {
    // Offline or slow: fall back to the cached copy below.
  }

  const cached = await matchPage(url.pathname);

  if (cached) {
    return cached;
  }

  try {
    return await network;
  } catch (error) {
    const startPage = SHELL_PAGES[0];

    if (url.pathname !== startPage && (await matchPage(startPage))) {
      return Response.redirect(startPage, 302);
    }

    throw error;
  }
}

async function cacheFirst(event, request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request, { ignoreVary: true });

  if (cached) {
    return cached;
  }

  const response = await fetch(request);

  if (response.status === 200 && response.type === "basic") {
    event.waitUntil(putInCache(cacheName, request, response.clone()));
  }

  return response;
}

// Media elements ask for byte ranges, and Safari plays audio only from
// partial responses, so ranges are cut from the cached file.
async function handleRangeRequest(event, request) {
  const cache = await caches.open(ASSETS_CACHE);
  const cached = await cache.match(request.url, { ignoreVary: true });

  if (!cached) {
    event.waitUntil(cacheWholeFile(cache, request.url));
    return fetch(request);
  }

  return sliceResponse(cached, request.headers.get("range"));
}

async function sliceResponse(response, rangeHeader) {
  const blob = await response.blob();
  const size = blob.size;
  const contentType =
    response.headers.get("content-type") ||
    blob.type ||
    "application/octet-stream";
  const range = /^bytes=(\d*)-(\d*)$/.exec((rangeHeader || "").trim());

  if (!range || (range[1] === "" && range[2] === "")) {
    return new Response(blob, {
      status: 200,
      headers: { "Accept-Ranges": "bytes", "Content-Type": contentType },
    });
  }

  let start;
  let end;

  if (range[1] === "") {
    start = Math.max(size - Number(range[2]), 0);
    end = size - 1;
  } else {
    start = Number(range[1]);
    end = range[2] === "" ? size - 1 : Math.min(Number(range[2]), size - 1);
  }

  if (start >= size || start > end) {
    return new Response(null, {
      status: 416,
      statusText: "Range Not Satisfiable",
      headers: { "Content-Range": `bytes */${size}` },
    });
  }

  const part = blob.slice(start, end + 1);

  return new Response(part, {
    status: 206,
    statusText: "Partial Content",
    headers: {
      "Accept-Ranges": "bytes",
      "Content-Length": String(part.size),
      "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Type": contentType,
    },
  });
}

function cacheWholeFile(cache, url) {
  if (!pendingDownloads.has(url)) {
    const download = fetch(url)
      .then((response) =>
        response.status === 200 ? cache.put(url, response) : undefined,
      )
      .catch(() => undefined)
      .finally(() => {
        pendingDownloads.delete(url);
      });

    pendingDownloads.set(url, download);
  }

  return pendingDownloads.get(url);
}

// Caches the shell pages, so each opens offline even if it was never visited.
// A network failure fails the install, and the browser retries it later.
async function cacheShellPages() {
  const cache = await caches.open(PAGES_CACHE);

  await Promise.all(
    SHELL_PAGES.map(async (page) => {
      const response = await fetch(page, { cache: "no-store" });

      if (!isCacheablePage(response)) {
        throw new Error(`Could not cache ${page} (${response.status}).`);
      }

      await cachePage(cache, page, response);
    }),
  );
}

async function cachePageInBackground(path, response) {
  try {
    await cachePage(await caches.open(PAGES_CACHE), path, response);
  } catch {
    // Offline midway or storage is full: the older cached copy stays.
  }
}

// Stores a page only after every /_next file it references is cached.
// Rejects when the network fails, leaving the older copy in place.
async function cachePage(cache, path, response) {
  const files = findBuildFiles(await response.clone().text());
  const added = await Promise.all(
    [...files].map((file) => cacheBuildFile(cache, file)),
  );

  // Newly cached stylesheets can load fonts of their own.
  const fonts = new Set();

  for (const file of [...files].filter((_, index) => added[index])) {
    if (!new URL(file, self.location.origin).pathname.endsWith(".css")) {
      continue;
    }

    const stylesheet = await cache.match(file);

    for (const font of findStylesheetFiles(
      stylesheet ? await stylesheet.text() : "",
      file,
    )) {
      if (!files.has(font)) {
        fonts.add(font);
      }
    }
  }

  await Promise.all([...fonts].map((file) => cacheBuildFile(cache, file)));
  await cache.put(path, response);
}

// Returns whether the file was newly cached.
async function cacheBuildFile(cache, file) {
  if (await cache.match(file, { ignoreVary: true })) {
    return false;
  }

  // /_next/static files are named by content hash, so a copy cached by an
  // earlier build is still correct. Optimized images are not, so each build
  // fetches its own.
  const copy = file.startsWith("/_next/static/")
    ? await caches.match(file, { ignoreVary: true })
    : undefined;
  const response = copy || (await fetch(file));

  // A missing file is skipped rather than failing: the runtime cache picks up
  // whatever the page really loads.
  if (response.status !== 200) {
    return false;
  }

  await cache.put(file, response);
  return true;
}

async function refreshShellAssets() {
  const cache = await caches.open(ASSETS_CACHE);

  // Best effort: assets that fail now are cached when the game loads them.
  await Promise.allSettled(
    SHELL_ASSETS.map(async (path) => {
      const cached = await cache.match(path, { ignoreVary: true });
      const response = cached
        ? await fetch(path, {
            cache: "no-store",
            headers: getRevalidationHeaders(cached),
          })
        : await fetch(path);

      // 304 means the cached copy is current.
      if (response.status === 200) {
        await cache.put(path, response);
      }
    }),
  );
}

function getRevalidationHeaders(response) {
  const headers = new Headers();
  const etag = response.headers.get("etag");
  const lastModified = response.headers.get("last-modified");

  if (etag) {
    headers.set("If-None-Match", etag);
  }

  if (lastModified) {
    headers.set("If-Modified-Since", lastModified);
  }

  return headers;
}

// Finds the /_next URLs in a page's HTML: script and stylesheet tags,
// preloaded fonts, optimized images, and the chunk lists inside the inlined
// React payload.
function findBuildFiles(html) {
  const files = new Set();

  for (const match of html.matchAll(
    /\/_next\/(?:static\/|image\?)[^"'\s\\<>()]+/g,
  )) {
    const file = match[0].replace(/&amp;/g, "&");

    // Image URLs inside the React payload stop at an escaped "&"; the complete
    // copies sit in the img attributes.
    if (file.startsWith("/_next/image?") && !/[?&]w=\d+/.test(file)) {
      continue;
    }

    files.add(file);
  }

  return files;
}

function findStylesheetFiles(css, stylesheetPath) {
  const files = new Set();
  const base = new URL(stylesheetPath, self.location.origin);

  for (const match of css.matchAll(/url\(\s*(['"]?)([^'")]+)\1\s*\)/g)) {
    const url = new URL(match[2], base);

    if (
      url.origin === self.location.origin &&
      url.pathname.startsWith("/_next/static/")
    ) {
      files.add(url.pathname + url.search);
    }
  }

  return files;
}

function isCacheablePage(response) {
  return (
    response.status === 200 &&
    response.type === "basic" &&
    !response.redirected &&
    (response.headers.get("content-type") || "").includes("text/html")
  );
}

async function matchPage(pathname) {
  const cache = await caches.open(PAGES_CACHE);

  return cache.match(pathname, { ignoreSearch: true, ignoreVary: true });
}

async function putInCache(cacheName, key, response) {
  try {
    const cache = await caches.open(cacheName);
    await cache.put(key, response);
  } catch {
    // Storage is full or unavailable: the app keeps working online.
  }
}

function withTimeout(promise, timeoutMs) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("Timed out."));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
