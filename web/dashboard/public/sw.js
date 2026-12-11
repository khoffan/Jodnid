// service worker ของ JodNid: เปิดแอปเร็ว/เปิดได้ตอนเน็ตหลุด + รับรูปที่แชร์เข้ามา
// ไม่ cache API (/api ถูก Vercel ส่งต่อไป backend) — ตัวเลขเงินต้องสดเสมอ
const CACHE = "jodnid-v1";
const SHARE_CACHE = "jodnid-share"; // ชื่อเดียวกับใน src/common/lib/pwa.js

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.add("/")).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE && k !== SHARE_CACHE).map((k) => caches.delete(k))),
      )
      .then(() => self.clients.claim()),
  );
});

const receiveShare = async (request) => {
  const file = (await request.formData()).get("file");
  if (file) {
    const cache = await caches.open(SHARE_CACHE);
    await cache.put("/shared-image", new Response(file, { headers: { "Content-Type": file.type } }));
  }
  return Response.redirect("/add?webapp=true", 303);
};

// หน้าเว็บ: เน็ตก่อน (deploy ใหม่เห็นทันที) เน็ตหลุดค่อยใช้ของที่เก็บไว้
const navigate = async (request) => {
  const cache = await caches.open(CACHE);
  try {
    const response = await fetch(request);
    if (response.ok) await cache.put("/", response.clone());
    return response;
  } catch {
    return (await cache.match("/")) || Response.error();
  }
};

// ไฟล์ใน /assets มี hash ในชื่อ → ใช้ของใน cache ได้เลย
const asset = async (request) => {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const response = await fetch(request);
  // ไฟล์ที่หายไปแล้วถูก rewrite เป็น index.html — ห้ามเก็บเป็น JS
  if (response.ok && !response.headers.get("Content-Type")?.includes("text/html")) {
    await cache.put(request, response.clone());
  }
  return response;
};

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.method === "POST" && url.pathname === "/share-target") {
    event.respondWith(receiveShare(request));
  } else if (request.mode === "navigate") {
    event.respondWith(navigate(request));
  } else if (request.method === "GET" && url.pathname.startsWith("/assets/")) {
    event.respondWith(asset(request));
  }
});

// Web Push จาก cron (เตือนจด / งบใกล้เกิน / สรุปเดือน) — payload: { title, body, url }
self.addEventListener("push", (event) => {
  const data = event.data ? event.data.json() : {};
  event.waitUntil(
    self.registration.showNotification(data.title || "จดนิด", {
      body: data.body || "",
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      data: { url: data.url || "/add?webapp=true" },
    }),
  );
});

// แตะแจ้งเตือน → ใช้หน้าต่างแอปที่เปิดอยู่ถ้ามี ไม่งั้นเปิดใหม่
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((wins) => {
      const win = wins.find((w) => w.url.startsWith(self.location.origin));
      return win ? win.focus().then((w) => w.navigate(url)) : self.clients.openWindow(url);
    }),
  );
});
