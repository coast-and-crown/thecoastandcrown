// The Coast & Crown: checkout. Runs on Supabase, not in the customer's browser.
//
// The browser only ever sends product ids, quantities and an address.
// Prices, shipping, tax, totals and stock are decided by the database (orders.sql).
//
// Secrets (Supabase > Edge Functions > Secrets), never in this repository:
//   PAYPAL_SANDBOX_CLIENT_ID, PAYPAL_SANDBOX_SECRET   for testing
//   PAYPAL_LIVE_SECRET                                for real payments
//   PAYPAL_LIVE_CLIENT_ID                             optional, replaces the one below
const LIVE_CLIENT_ID = "BAApOKkHKsxULov6GV3RGVNYaelybcDE-w0Sel6drMtV324VYcde1nJUgHF_eOggraqn9ylRL01Tqgckyk";

type Env = "sandbox" | "live";
// deno-lint-ignore no-explicit-any
type Any = any;
const env = (k: string) => Deno.env.get(k) ?? "";
const SB_URL = env("SUPABASE_URL");
const named = (k: string, legacy: string) => { try { return JSON.parse(env(k)).default || env(legacy); } catch { return env(legacy); } };
const SECRET_KEY = named("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY");
const PUBLIC_KEY = named("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY");

const CORS = {
  "Access-Control-Allow-Origin": "*",   // safe: nothing here relies on cookies
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });

// An error whose text is written for the customer
class Say extends Error { constructor(msg: string, public status = 400, public code = "") { super(msg); } }

// ---------- database ----------
async function db(fn: string, args: Any = {}, userToken?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json", apikey: userToken ? PUBLIC_KEY : SECRET_KEY };
  if (userToken) headers.Authorization = `Bearer ${userToken}`;
  else if (SECRET_KEY.startsWith("eyJ")) headers.Authorization = `Bearer ${SECRET_KEY}`;   // older style key
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, { method: "POST", headers, body: JSON.stringify(args) });
  const text = await r.text();
  const data = text ? JSON.parse(text) : null;
  if (r.ok) return data;
  if (data?.code === "P0001") throw new Say(data.message);   // our own messages from orders.sql
  throw new Error(`db ${fn} ${r.status} ${data?.code} ${data?.message}`);
}
async function mode(): Promise<string> {
  const r = await fetch(`${SB_URL}/rest/v1/shop_settings?select=mode`, { headers: { apikey: PUBLIC_KEY } });
  if (!r.ok) throw new Error(`settings ${r.status}`);
  return (await r.json())[0]?.mode ?? "closed";
}
async function isAdmin(req: Request) {
  const token = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token.startsWith("eyJ")) return false;
  try { return (await db("is_shop_admin", {}, token)) === true; } catch { return false; }
}

// ---------- PayPal ----------
const creds = (e: Env) => e === "live"
  ? { id: env("PAYPAL_LIVE_CLIENT_ID") || LIVE_CLIENT_ID, secret: env("PAYPAL_LIVE_SECRET"), base: env("PAYPAL_LIVE_BASE") || "https://api-m.paypal.com" }
  : { id: env("PAYPAL_SANDBOX_CLIENT_ID"), secret: env("PAYPAL_SANDBOX_SECRET"), base: env("PAYPAL_SANDBOX_BASE") || "https://api-m.sandbox.paypal.com" };
const tokens: Record<string, { value: string; until: number }> = {};
async function token(e: Env) {
  if (tokens[e]?.until > Date.now()) return tokens[e].value;
  const c = creds(e);
  if (!c.id.trim() || !c.secret.trim()) throw new Error(`PayPal ${e} credentials are not saved`);
  const r = await fetch(`${c.base}/v1/oauth2/token`, {
    method: "POST", signal: AbortSignal.timeout(15000), body: "grant_type=client_credentials",
    headers: { Authorization: "Basic " + btoa(`${c.id.trim()}:${c.secret.trim()}`), "Content-Type": "application/x-www-form-urlencoded" },
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`PayPal ${e} sign-in failed: ${r.status} ${d.error ?? ""}`);
  tokens[e] = { value: d.access_token, until: Date.now() + (d.expires_in - 120) * 1000 };
  return d.access_token as string;
}
async function paypal(e: Env, method: string, path: string, body?: unknown, requestId?: string) {
  const r = await fetch(creds(e).base + path, {
    method, signal: AbortSignal.timeout(30000), body: body === undefined ? undefined : JSON.stringify(body),
    headers: { Authorization: `Bearer ${await token(e)}`, "Content-Type": "application/json", Prefer: "return=representation",
      ...(requestId ? { "PayPal-Request-Id": requestId } : {}) },
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data, issue: data?.details?.[0]?.issue ?? data?.name ?? "" };
}
const usd = (n: number | string) => ({ currency_code: "USD", value: Number(n).toFixed(2) });
const publicOrder = (o: Any) => ({ number: `CC-${o.order_number}`, status: o.status, total: Number(o.total), test: o.env === "sandbox" });

// ---------- steps ----------
async function create(req: Request, b: Any, e: Env) {
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const day = new Date().toISOString().slice(0, 10);   // the hash changes daily, so it can't track anyone
  const hash = ip ? [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${day}|${ip}|${SECRET_KEY}`)))]
    .slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("") : null;
  await token(e);   // fail before creating an order if PayPal isn't set up
  const o = await db("checkout_create", { p_customer: b.customer ?? {}, p_items: b.items ?? [], p_client_hash: hash });
  const r = await paypal(e, "POST", "/v2/checkout/orders", {
    intent: "CAPTURE",
    purchase_units: [{
      custom_id: o.id, invoice_id: `CC-${o.order_number}`, description: "The Coast & Crown order",
      amount: { ...usd(o.total), breakdown: { item_total: usd(o.subtotal), shipping: usd(o.shipping), tax_total: usd(o.tax) } },
      items: o.items.map((i: Any) => ({ name: i.name.slice(0, 127), quantity: String(i.qty), unit_amount: usd(i.price), category: "PHYSICAL_GOODS" })),
      shipping: { type: "SHIPPING", name: { full_name: o.customer_name }, address: {
        address_line_1: o.address1, ...(o.address2 ? { address_line_2: o.address2 } : {}),
        admin_area_2: o.city, admin_area_1: o.state, postal_code: o.zip, country_code: "US" } },
    }],
    // the address was entered on our page and the tax depends on it, so PayPal must not change it
    application_context: { brand_name: "The Coast & Crown", shipping_preference: "SET_PROVIDED_ADDRESS", user_action: "PAY_NOW",
      payment_method: { payee_preferred: "IMMEDIATE_PAYMENT_REQUIRED" } },
  }, `create-${o.id}`);
  if (!r.ok || !r.data.id) {
    console.error("paypal create", r.status, r.issue, r.data?.debug_id);
    if (/ADDRESS|POSTAL|CITY|STATE/.test(r.issue)) throw new Say("PayPal didn't recognise that address. Please check the street, city, state and ZIP code.");
    throw new Say("PayPal couldn't start the payment. Please try again in a moment.", 502);
  }
  await db("checkout_attach", { p_order: o.id, p_paypal: r.data.id });
  return { paypalOrderId: r.data.id, order: publicOrder(o) };
}

// Look at one PayPal payment and record its real state. Returns our order.
async function settle(o: Any, cap: Any) {
  if (["COMPLETED", "PENDING", "REFUNDED", "PARTIALLY_REFUNDED"].includes(cap.status)) {
    const out = await db("checkout_finalize", { p_order: o.id, p_capture: cap.id, p_amount: Number(cap.amount?.value),
      p_currency: cap.amount?.currency_code, p_status: cap.status });
    if (cap.status.endsWith("REFUNDED")) await db("checkout_refund", { p_order: o.id, p_full: cap.status === "REFUNDED" });
    return out;
  }
  await db("checkout_release", { p_order: o.id, p_final: true });   // DECLINED or FAILED
  return { ...o, status: "failed" };
}
const captureIn = (data: Any) => data?.purchase_units?.[0]?.payments?.captures?.at(-1);

async function capture(paypalId: string) {
  if (!/^[A-Z0-9]{8,40}$/i.test(paypalId)) throw new Say("We could not find that order.");
  const { result, order: o } = await db("checkout_begin", { p_paypal: paypalId });
  if (result === "done") return { order: publicOrder(o) };
  if (result === "busy") throw new Say("Your payment is still being processed.", 409, "BUSY");

  const unsure = () => new Say(`We are confirming your payment with PayPal. Please don't pay again. Your order is CC-${o.order_number}; email us if you don't hear from us today.`, 502, "UNSURE");
  let r;
  try { r = await paypal(o.env, "POST", `/v2/checkout/orders/${paypalId}/capture`, {}, `capture-${o.id}-${o.capture_attempt}`); }
  catch (err) { console.error("capture unreachable", o.order_number, String(err)); throw unsure(); }

  let cap = r.ok ? captureIn(r.data) : null;
  if (!cap) {   // refused or unclear: ask PayPal what really happened before touching anything
    console.error("paypal capture", o.order_number, r.status, r.issue, r.data?.debug_id);
    const look = await paypal(o.env, "GET", `/v2/checkout/orders/${paypalId}`).catch(() => null);
    if (!look?.ok) throw unsure();
    cap = captureIn(look.data);
    if (!cap) {
      if (r.status >= 500 || r.status === 429 || r.status === 409) throw unsure();
      await db("checkout_release", { p_order: o.id, p_final: false });
      if (r.issue === "INSTRUMENT_DECLINED") throw new Say("That card was declined. Please choose another way to pay.", 402, "INSTRUMENT_DECLINED");
      throw new Say("PayPal could not take the payment. You have not been charged. Please try again.", 402);
    }
  }
  const done = await settle(o, cap);
  if (done.status === "failed") throw new Say("The payment was declined and you have not been charged. Please try another card.", 402);
  return { order: publicOrder(done) };
}

// Back store: ask PayPal again about an order that got stuck
async function recheck(id: string) {
  const o = await db("checkout_get", { p_order: id, p_paypal: null });
  if (!o?.paypal_order_id) throw new Say("That order never reached PayPal.");
  const r = await paypal(o.env, "GET", `/v2/checkout/orders/${o.paypal_order_id}`);
  if (!r.ok && r.status !== 404) throw new Say("PayPal didn't answer. Please try again.", 502);
  const cap = captureIn(r.data);
  if (cap) return { status: (await settle(o, cap)).status };
  if (o.status === "capturing" && Date.now() - Date.parse(o.capture_started_at) < 120000) throw new Say("This payment is still in progress. Try again in two minutes.");
  await db("checkout_release", { p_order: o.id, p_final: true });
  return { status: (await db("checkout_get", { p_order: o.id, p_paypal: null })).status };
}

// PayPal tells us about payments and refunds. The message itself is never trusted:
// we only take the payment id from it, then ask PayPal directly with our own credentials.
async function webhook(e: Env, body: Any) {
  const type = String(body?.event_type ?? ""), res = body?.resource ?? {};
  if (!type.startsWith("PAYMENT.CAPTURE.")) return;
  const up = (res.links ?? []).find((l: Any) => l.rel === "up")?.href ?? "";
  const id = /REFUNDED|REVERSED/.test(type) ? (up.match(/\/captures\/([A-Z0-9]+)$/i)?.[1] ?? res.id) : res.id;
  if (!/^[A-Z0-9]{8,40}$/i.test(String(id))) return;
  const r = await paypal(e, "GET", `/v2/payments/captures/${id}`);
  if (r.status === 404) return;
  if (!r.ok) throw new Error(`webhook lookup ${r.status}`);   // PayPal will send it again
  if (!/^[0-9a-f-]{36}$/.test(r.data.custom_id ?? "")) return;
  const o = await db("checkout_get", { p_order: r.data.custom_id, p_paypal: null });
  if (o && o.env === e) await settle(o, r.data);
}

// Back store: is PayPal connected? Also registers the webhook, so nobody has to do it by hand.
async function connection(m: string) {
  const e: Env = m === "live" ? "live" : "sandbox", c = creds(e);
  const out: Any = { mode: m, clientId: !!c.id, secret: !!c.secret, connected: false, webhook: false };
  if (!c.id || !c.secret) return out;
  try { delete tokens[e]; await token(e); out.connected = true; } catch (err) { console.error(String(err)); return out; }
  const url = `${SB_URL}/functions/v1/checkout/webhook/${e}`;
  const list = await paypal(e, "GET", "/v1/notifications/webhooks");
  out.webhook = !!list.data?.webhooks?.some((w: Any) => w.url === url);
  if (list.ok && !out.webhook) {
    const r = await paypal(e, "POST", "/v1/notifications/webhooks", { url, event_types:
      ["COMPLETED", "PENDING", "DENIED", "DECLINED", "REFUNDED", "REVERSED"].map((x) => ({ name: `PAYMENT.CAPTURE.${x}` })) });
    out.webhook = r.ok;
    if (!r.ok) console.error("webhook setup", r.status, r.issue);
  }
  return out;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "Not found" }, 404);
  try {
    const text = await req.text();
    if (text.length > 200000) return json({ error: "Too large" }, 413);
    let b: Any; try { b = JSON.parse(text); } catch { return json({ error: "Bad request" }, 400); }

    const hook = new URL(req.url).pathname.match(/\/webhook\/(sandbox|live)$/);
    if (hook) { await webhook(hook[1] as Env, b); return json({ ok: true }); }

    const m = await mode();
    if (b?.action === "status" || b?.action === "recheck") {
      if (!(await isAdmin(req))) return json({ error: "Not allowed" }, 403);
      return json(b.action === "status" ? await connection(m) : await recheck(String(b.id)));
    }
    if (b?.action === "capture") return json(await capture(String(b.paypalOrderId ?? "")));

    const e: Env = m === "live" ? "live" : "sandbox", c = creds(e);
    const open = m === "live" ? !!c.secret : m === "sandbox" && (await isAdmin(req));
    if (b?.action === "config") return json(open ? { open, test: e === "sandbox", clientId: c.secret ? c.id : "" } : { open: false });
    if (b?.action === "quote") return json(await db("checkout_quote", { p_items: b.items ?? [], p_state: b.state ?? null, p_county: b.county ?? null }));
    if (b?.action === "create") {
      if (!open) throw new Say("Checkout opens very soon.", 403);
      return json(await create(req, b, e));
    }
    return json({ error: "Not found" }, 404);
  } catch (err) {
    if (err instanceof Say) return json({ error: err.message, code: err.code }, err.status);
    console.error(err instanceof Error ? err.message : String(err));
    return json({ error: "Something went wrong on our side. Please try again in a moment." }, 500);
  }
});
