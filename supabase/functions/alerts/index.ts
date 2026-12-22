// The Coast & Crown: sends a phone alert when an order is paid (Web Push).
// Anyone can call this, but an order only ever produces one alert, and only once it is really paid.
// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => Deno.env.get(k) ?? "";
const URL_ = env("SUPABASE_URL");
const named = (k: string, old: string) => { try { return JSON.parse(env(k)).default || env(old); } catch { return env(old); } };
const SECRET = named("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"), PUBLIC = named("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

async function db(fn: string, args: Any = {}, user?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: user ? PUBLIC : SECRET };
  if (user) headers.Authorization = `Bearer ${user}`; else if (SECRET.startsWith("eyJ")) headers.Authorization = `Bearer ${SECRET}`;
  const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
  const t = await r.text();
  if (!r.ok) throw new Error(`db ${fn} ${r.status}`);
  return t ? JSON.parse(t) : null;
}
const b64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b as ArrayBuffer))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const un64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const utf = (s: string) => new TextEncoder().encode(s);
const join = (...a: Uint8Array[]) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

// The shop's own signing key. Made here once and kept in a table nobody else can read.
async function keys() {
  let k = await db("alerts_keys", { p_public: null, p_private: null });
  if (!k) {
    const p = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]) as CryptoKeyPair;
    k = await db("alerts_keys", { p_public: b64(await crypto.subtle.exportKey("raw", p.publicKey)), p_private: await crypto.subtle.exportKey("jwk", p.privateKey) });
  }
  return k;
}
async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) {
  const k = await crypto.subtle.importKey("raw", ikm as Any, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: salt as Any, info: info as Any }, k, len * 8));
}
// RFC 8291: only the phone can read the message
async function seal(d: Any, text: string) {
  const ua = un64(d.p256dh), me = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]) as CryptoKeyPair;
  const mine = new Uint8Array(await crypto.subtle.exportKey("raw", me.publicKey));
  const theirs = await crypto.subtle.importKey("raw", ua, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: theirs }, me.privateKey, 256));
  const ikm = await hkdf(un64(d.auth), shared, join(utf("WebPush: info\0"), ua, mine), 32), salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", await hkdf(salt, ikm, utf("Content-Encoding: aes128gcm\0"), 16) as Any, "AES-GCM", false, ["encrypt"]);
  const iv = await hkdf(salt, ikm, utf("Content-Encoding: nonce\0"), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv as Any }, key, join(utf(text), new Uint8Array([2])) as Any));
  return join(salt, new Uint8Array([0, 0, 16, 0, 65]), mine, body);
}
// only real push services, never an address somebody made up
const allowed = (u: URL) => (u.protocol === "https:" && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname)) || (!!env("ALERTS_TEST_HOST") && u.host === env("ALERTS_TEST_HOST"));

async function send(msg: Any, only?: string) {
  const devices = (await db("alerts_devices")).filter((d: Any) => !only || d.endpoint === only);
  if (!devices.length) return { devices: 0, sent: 0 };
  const k = await keys(), sign = await crypto.subtle.importKey("jwk", k.private_key, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const done = await Promise.all(devices.map(async (d: Any) => {
    try {
      const u = new URL(d.endpoint); if (!allowed(u)) return false;
      const head = `${b64(utf('{"typ":"JWT","alg":"ES256"}'))}.${b64(utf(JSON.stringify({ aud: u.origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: "mailto:coastncrown@gmail.com" })))}`;
      const jwt = `${head}.${b64(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, sign, utf(head)))}`;
      const r = await fetch(u, { method: "POST", redirect: "error", signal: AbortSignal.timeout(15000), body: await seal(d, JSON.stringify(msg)) as Any,
        headers: { Authorization: `vapid t=${jwt}, k=${k.public_key}`, "Content-Encoding": "aes128gcm", "Content-Type": "application/octet-stream", TTL: "86400", Urgency: "high" } });
      if (r.status === 404 || r.status === 410) await db("alerts_forget", { p_endpoint: d.endpoint });   // that phone turned alerts off
      if (!r.ok) console.error("push", u.hostname, r.status, (await r.text()).slice(0, 200));
      return r.ok;
    } catch (e) { console.error("push", String(e)); return false; }
  }));
  return { devices: devices.length, sent: done.filter(Boolean).length };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  try {
    const text = await req.text(); if (text.length > 5000) return json({ error: "Too large" }, 413);
    let b: Any; try { b = JSON.parse(text); } catch { return json({ error: "Bad request" }, 400); }
    if (/^[0-9a-f-]{36}$/.test(b?.order ?? "")) {
      const o = await db("alerts_claim", { p_order: b.order });
      if (o) await send({ title: `${o.env === "sandbox" ? "TEST order" : o.status === "review" ? "Order to check" : "New order"}: $${Number(o.total).toFixed(2)}`,
        body: `${o.items.map((i: Any) => `${i.qty} × ${i.name}`).join(", ").slice(0, 160)} (CC-${o.order_number})`, tag: `CC-${o.order_number}` });
      return json({ ok: true });
    }
    const user = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!user.startsWith("eyJ") || (await db("is_shop_admin", {}, user).catch(() => false)) !== true) return json({ error: "Not allowed" }, 403);
    if (b?.action === "key") return json({ key: (await keys()).public_key });
    if (b?.action === "test") return json(await send({ title: "Alerts are on", body: "You'll get one like this for every paid order.", tag: "test" }, String(b.endpoint ?? "")));
    return json({ error: "Not found" }, 404);
  } catch (e) { console.error(e instanceof Error ? e.message : String(e)); return json({ error: "Something went wrong. Please try again." }, 500); }
});
