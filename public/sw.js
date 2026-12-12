// Saving data (Netlify charges per GB and per request):
//  - the page (index.html) is checked with the server each open; unchanged -> tiny "304" reply, not the whole file
//  - fonts, pictures, icons are kept on the phone and never downloaded again
//    (to change one of these files, give it a NEW file name)
//  - on an app update, files already on the phone are copied over instead of downloaded again
const CACHE = "durud-v56";
const PAGE = ["./", "index.html"];
const STATIC = ["manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "apple-touch-icon.png", "dome.jpg", "hero.jpg", "uthmani.woff2", "saw.woff2", "rd.woff2", "quran.woff2", "splash.webp", "arcomma.woff2", "badge-96.png", "bn-num-400.woff2", "bn-num-500.woff2", "bn-num-600.woff2", "bn-num-700.woff2"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(async c => {
    await c.addAll(PAGE.map(u => new Request(u, { cache: "no-cache" })));
    for (const u of STATIC) {
      const old = await caches.match(u);
      if (old) await c.put(u, old); else await c.add(u).catch(() => {});
    }
  }));
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== "durud-audio").map(k => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return;
  if (url.pathname.includes("/audio/") || url.pathname.includes("/api/") || url.pathname.includes("/.netlify/")) return;
  const isPage = req.mode === "navigate" || url.pathname === "/" || url.pathname.endsWith("/index.html");
  if (isPage) {
    // ask the server "has it changed?" — unchanged costs almost nothing
    e.respondWith(
      fetch(req, { cache: "no-cache" }).then(res => {
        if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put("index.html", cp)); }
        return res;
      }).catch(() => caches.match("index.html"))
    );
    return;
  }
  // everything else: phone copy first, network only if missing
  e.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
      return res;
    }))
  );
});

/* ---------- daily reminders ----------
   The server only says which reminder this is ("morning" / "evening").
   Today's count comes from the copy the app keeps in IndexedDB on this phone. */
const BN = "০১২৩৪৫৬৭৮৯";
const bn = n => Number(n).toLocaleString("en-IN").replace(/\d/g, d => BN[d]);
const isoLocal = d => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");

function readMirror() {
  return new Promise(res => {
    try {
      const rq = indexedDB.open("durud", 1);
      rq.onupgradeneeded = () => rq.result.createObjectStore("kv");
      rq.onerror = () => res(null);
      rq.onsuccess = () => {
        try {
          const g = rq.result.transaction("kv").objectStore("kv").get("state");
          g.onsuccess = () => res(g.result || null); g.onerror = () => res(null);
        } catch (e) { res(null); }
      };
    } catch (e) { res(null); }
  });
}

function compose(kind, m) {
  if (!m || !m.daily) return ["🌙 দুরুদ", "আজকের দুরুদ পড়েছেন? একটু সময় নিয়ে পড়ে নিন, প্রিয় নবীজী ﷺ-এর জন্য।"];
  const t = (m.days && m.days[isoLocal(new Date())]) || 0, d = m.daily, left = d - t;
  const before = m.dayMode === "midnight" ? "আজকের মধ্যে" : "মাগরিবের আগে";
  if (t >= d) return ["🏆 আলহামদুলিল্লাহ! আজকের " + bn(d) + " পূর্ণ", "চাইলে আরেকটু পড়তে পারেন।"];
  if (t > 0) return ["📿 মাশাআল্লাহ! " + bn(t) + " হয়েছে",
    kind === "evening" ? "আর মাত্র " + bn(left) + " বাকি। " + before + " পূর্ণ করে ফেলুন ইনশাআল্লাহ।" : "আর " + bn(left) + " বাকি। আজকের লক্ষ্য পূরণে এগিয়ে চলুন।"];
  return ["🌙 দুরুদ", kind === "evening" ? before + " এখনো সময় আছে। আজকের দুরুদ পড়া শুরু করুন।" : "আজকের দুরুদ পড়া এখনো শুরু হয়নি। একটু সময় নিয়ে শুরু করুন, প্রিয় নবীজী ﷺ-এর জন্য।"];
}

self.addEventListener("push", e => {
  let kind = "morning";
  try { kind = (e.data && e.data.json().kind) || kind; } catch (x) {}
  e.waitUntil(readMirror().then(m => {
    const [title, body] = compose(kind, m);
    return self.registration.showNotification(title, { body, icon: "icon-192.png", badge: "badge-96.png", tag: "durud-reminder", lang: "bn", data: { url: "./" } });
  }));
});

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    for (const c of list) if ("focus" in c) return c.focus();
    return clients.openWindow("./");
  }));
});
