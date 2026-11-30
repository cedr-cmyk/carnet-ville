// La ville du carnet : garde une copie des fichiers pour s'ouvrir sans réseau (les données, elles, viennent de Supabase).
const CACHE = "ville-v2";
const FICHIERS = ["./", "index.html", "ville.js", "config.js", "manifest.webmanifest", "icon-64.png", "icon-192.png", "icon-512.png"];
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FICHIERS)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== "GET" || u.origin !== location.origin || !u.pathname.includes("/carnet-ville/")) return;
  // réseau d'abord, la copie seulement si pas de réseau
  e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request)));
});
