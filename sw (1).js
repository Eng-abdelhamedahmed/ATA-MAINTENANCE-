/* ATA maintenance – service worker: offline cache + daily summary notification */
const CACHE = "ata-maint-v5.4";
const FILES = ["./", "index.html", "manifest.webmanifest", "icon-192.png", "icon-512.png", "icon-maskable-512.png", "badge-96.png", "apple-touch-icon.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request; if (r.method !== "GET" || new URL(r.url).origin !== location.origin) return;
  if (r.mode === "navigate" || /\/(index\.html)?$/.test(new URL(r.url).pathname)) { // the app page: always try the newest copy first
    e.respondWith(fetch(r, { cache: "no-store" }).then(res => { if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put("index.html", cp)); } return res; }).catch(() => caches.match(r, { ignoreSearch: true }).then(h => h || caches.match("index.html"))));
    return;
  }
  e.respondWith(caches.match(r, { ignoreSearch: true }).then(hit => {
    const net = fetch(r).then(res => { if (res && res.ok) { const cp = res.clone(); caches.open(CACHE).then(c => c.put(r, cp)); } return res; }).catch(() => hit || caches.match("index.html"));
    return hit || net;
  }));
});
function readDB() { return new Promise(res => { try { const o = indexedDB.open("factory-maintenance", 1); o.onupgradeneeded = () => o.result.createObjectStore("kv");
  o.onsuccess = () => { try { const t = o.result.transaction("kv").objectStore("kv").get("db"); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); } catch (e) { res(null); } }; o.onerror = () => res(null); } catch (e) { res(null); } }); }
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
async function summary() {
  const db = await readDB(); if (!db) return null;
  const eq = new Map((db.equipment || []).map(e => [e.key, e])), live = k => { const e = eq.get(k); return !e || e.status !== "مكهن"; }, today = iso(new Date());
  const open = (db.breakdowns || []).filter(b => b.status !== "مكتمل" && live(b.eqKey));
  const over = (db.pm || []).filter(p => live(p.eqKey) && p.freqDays && p.lastDone && iso(new Date(new Date(p.lastDone + "T00:00").getTime() + p.freqDays * 864e5)) < today);
  const lateReq = (db.reqs || []).filter(r => { if (["مرفوض", "ملغي", "متوقف مؤقتًا"].includes(r.status)) return false; const its = (r.items || []).filter(i => i.name);
    const done = its.length && its.every(i => (+i.rq || 0) >= (+i.qty || 0) && (+i.qty || 0) > 0); return !done && r.needBy && r.needBy < today; });
  const L = []; if (open.length) L.push(`${open.length} عطل مفتوح`); if (over.length) L.push(`${over.length} صيانة وقائية متأخرة`); if (lateReq.length) L.push(`${lateReq.length} طلب احتياج متأخر`);
  return { body: L.join(" · "), go: open.length ? "#bd" : over.length ? "#pm" : "#req" };
}
self.addEventListener("periodicsync", e => { if (e.tag !== "daily-check") return;
  e.waitUntil(summary().then(s => s && s.body ? self.registration.showNotification("صيانة ATA – تذكير", { body: s.body, icon: "icon-192.png", badge: "badge-96.png", tag: "daily", lang: "ar", dir: "rtl", data: { go: s.go } }) : null)); });
self.addEventListener("notificationclick", e => { e.notification.close(); const go = (e.notification.data && e.notification.data.go) || "#home";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(cs => { for (const c of cs) { c.focus(); c.navigate && c.navigate("./" + go); return; } return self.clients.openWindow("./" + go); })); });
