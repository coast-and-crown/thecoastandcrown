// Checkout page. It collects the address and shows totals; the server decides every amount.
(function () {
  const $ = id => document.getElementById(id);
  const money = n => "$" + Number(n).toFixed(2);
  const db = window.ccDb, form = $("co-form");
  let cart = {}, live = new Map(), rates = null, clientId = "", test = false, sdk = null, busy = false;
  try { cart = JSON.parse(localStorage.getItem("cc_cart") || "{}"); } catch (e) {}
  const items = () => Object.entries(cart).map(([id, qty]) => ({ id, qty }));
  $("year").textContent = new Date().getFullYear();
  const toggle = document.querySelector(".menu-toggle");
  toggle.addEventListener("click", () => toggle.setAttribute("aria-expanded", $("menu").classList.toggle("open")));

  const stop = text => { $("co-body").classList.add("hidden"); $("co-state").classList.remove("hidden"); $("co-state").textContent = text; };
  const say = text => { $("co-msg").textContent = text || ""; if (text) $("co-msg").scrollIntoView({ block: "center" }); };

  async function start() {
    if (!db.ready) return stop("Checkout opens very soon.");
    if (!items().length) return stop("Your basket is empty.");
    try {
      const [cfg, prod, tax] = await Promise.all([db.checkout({ action: "config" }), db.loadProducts(),
        db.client.from("nc_tax_rates").select("county").order("county")]);
      if (!cfg.open) return stop("Checkout opens very soon. Your basket will be waiting for you.");
      if (!cfg.clientId) return stop("PayPal isn't connected yet. See Orders in the back store.");
      if (prod.error || tax.error) throw new Error("We couldn't load your basket. Please reload the page.");
      clientId = cfg.clientId; test = cfg.test;
      $("co-test").classList.toggle("hidden", !cfg.test);
      // forget pieces that are no longer on sale
      rates = prod.settings;
      live = new Map(prod.products.filter(p => p.stock > 0).map(p => [p.id, p]));
      for (const id of Object.keys(cart)) if (!live.has(id)) delete cart[id]; else cart[id] = Math.min(cart[id], live.get(id).stock);
      if (!items().length) return stop("The pieces in your basket have sold out.");
      preview();
      tax.data.forEach(t => $("c-county").add(new Option(t.county, t.county)));
      $("co-state").classList.add("hidden"); $("co-body").classList.remove("hidden");
    } catch (e) { stop(e.message); }
  }

  // The basket lines with + and − buttons, and the amounts we know before the address
  function preview() {
    let sub = 0;
    $("co-items").replaceChildren(...items().map(({ id, qty }) => {
      const p = live.get(id), row = document.createElement("div"), info = document.createElement("div"), name = document.createElement("strong"), pic = document.createElement("img"), gone = document.createElement("button"), price = document.createElement("span"), box = document.createElement("div"), n = document.createElement("span");
      const button = (label, text, step, off) => { const x = document.createElement("button"); x.type = "button"; x.textContent = text; x.setAttribute("aria-label", `${label} ${p.name}`); x.disabled = off; x.addEventListener("click", () => step(id)); return x; };
      row.className = "line"; name.textContent = p.name; pic.className = "thumb"; pic.alt = ""; pic.src = p.image || window.ccDb.standIn(p.category);
      price.textContent = money(p.price * qty); price.className = "line-price";
      gone.type = "button"; gone.className = "remove"; gone.textContent = "Remove"; gone.setAttribute("aria-label", `Remove ${p.name}`); gone.addEventListener("click", () => edit(id, -qty));
      info.className = "line-info"; sub += p.price * qty;
      box.className = "qty"; n.textContent = qty;
      box.append(button("Remove one", "−", x => edit(x, -1), false), n, button("Add one", "+", x => edit(x, 1), qty >= p.stock));
      box.append(gone); info.append(name, price, box); row.append(pic, info); return row;
    }));
    const flat = rates ? rates.shippingFlat : null, free = rates && rates.freeShippingOver !== null && sub >= rates.freeShippingOver;
    const ship = free ? 0 : flat;
    $("t-sub").textContent = money(sub);
    $("t-ship").textContent = ship === null ? "—" : ship ? money(ship) : "Free";
    $("t-taxl").textContent = "Sales tax"; $("t-tax").textContent = $("c-state").value && $("c-state").value !== "NC" ? money(0) : "NC orders only";
    $("t-total").textContent = ship === null ? "—" : money(sub + ship);
  }
  function edit(id, step) {
    if (busy) return;
    cart[id] += step; if (cart[id] <= 0) delete cart[id];
    try { localStorage.setItem("cc_cart", JSON.stringify(cart)); } catch (e) {}
    if (!items().length) return stop("Your basket is empty.");
    changed();
  }

  const customer = () => Object.fromEntries(new FormData(form));
  function changed() {   // any edit means the total has to be worked out again
    if (busy) return;
    const nc = $("c-state").value === "NC";
    $("county-field").classList.toggle("hidden", !nc); $("c-county").required = nc;
    if (!nc) $("c-county").value = "";
    $("co-pay").classList.add("hidden"); $("co-next").classList.remove("hidden");
    preview();
    say("");
  }
  form.addEventListener("input", changed); form.addEventListener("change", changed);

  function check() {
    let first = null;
    const need = { name: "your full name", email: "a valid email address", address1: "your street address", city: "your city", state: "your state", zip: "a 5-digit ZIP code", county: "your county" };
    for (const el of form.elements) {
      if (!el.name) continue;
      const bad = !el.checkValidity() || (el.required && !el.value.trim()) || (el.name === "zip" && !/^\d{5}(-\d{4})?$/.test(el.value.trim()));
      el.setAttribute("aria-invalid", bad);
      if (bad && !first) first = el;
    }
    if (first) { say(`Please enter ${need[first.name] || "this field"}.`); first.focus(); }
    return !first;
  }

  function loadSdk() {
    return sdk = sdk || new Promise((ok, no) => {
      const s = document.createElement("script");
      s.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=USD&intent=capture&components=buttons&locale=en_US${test ? "&buyer-country=US" : ""}`;   // always English; tests behave like a US customer
      s.onload = () => window.paypal ? ok() : no(); s.onerror = () => { sdk = null; s.remove(); no(); };
      document.head.append(s);
    });
  }

  form.addEventListener("submit", async e => {
    e.preventDefault();
    if (!check()) return;
    const btn = $("co-next"); btn.disabled = true; btn.textContent = "One moment…"; say("");
    try {
      const c = customer(), q = await db.checkout({ action: "quote", items: items(), state: c.state, county: c.county });
      $("t-sub").textContent = money(q.subtotal);
      $("t-ship").textContent = Number(q.shipping) ? money(q.shipping) : "Free";
      $("t-taxl").textContent = Number(q.tax_rate) ? `NC sales tax (${+(q.tax_rate * 100).toFixed(3)}%)` : "Sales tax";
      $("t-tax").textContent = money(q.tax); $("t-total").textContent = money(q.total);
      await loadSdk().catch(() => { throw new Error("PayPal didn't load. If you use an ad blocker, allow paypal.com, then try again."); });
      await showButtons();
      btn.classList.add("hidden"); $("co-pay").classList.remove("hidden");
      $("co-pay").scrollIntoView({ block: "center", behavior: "smooth" });
    } catch (err) { say(err.message); }
    btn.disabled = false; btn.textContent = "Continue to payment";
  });

  let problem = "";
  async function showButtons() {
    $("paypal-buttons").replaceChildren();
    await window.paypal.Buttons({
      style: { layout: "vertical", shape: "rect", height: 48 },
      createOrder: async () => {
        problem = ""; say("");
        try {
          const r = await db.checkout({ action: "create", items: items(), customer: customer() });
          $("t-total").textContent = money(r.order.total);
          return r.paypalOrderId;
        } catch (e) { problem = e.message; throw e; }
      },
      onApprove: async (data, actions) => {
        busy = true; say("");
        try {
          let r;
          for (let i = 0; ; i++) {   // the server is safe to ask twice: it never charges twice
            try { r = await db.checkout({ action: "capture", paypalOrderId: data.orderID }); break; }
            catch (e) {
              if (e.code === "INSTRUMENT_DECLINED") { say(e.message); return actions.restart(); }
              if (!["BUSY", "NETWORK"].includes(e.code)) throw e;
              if (i >= 14) throw Object.assign(new Error("We are still confirming your payment. Please don't pay again. Email us if you don't hear from us today."), { code: "UNSURE" });
              await new Promise(ok => setTimeout(ok, 5000));
            }
          }
          done(r.order);
        } catch (e) { problem = e.message; e.code === "UNSURE" ? stop(e.message) : say(e.message); }
        finally { busy = false; }
      },
      onCancel: () => say("Payment cancelled. You have not been charged."),
      onError: err => { console.error(err); say(problem || "PayPal had a problem and the payment didn't start. Please try again."); }
    }).render("#paypal-buttons");
  }

  function done(o) {
    try { localStorage.removeItem("cc_cart"); } catch (e) {}
    $("co-body").classList.add("hidden");
    $("co-title").textContent = "Order received";
    $("d-no").textContent = o.number;
    $("d-text").textContent = o.status === "pending"
      ? `PayPal is still reviewing your payment of ${money(o.total)}. We will post your order as soon as it clears.`
      : `We received your payment of ${money(o.total)}. PayPal is emailing your receipt, and we will email your USPS tracking number when your order is posted.`;
    $("co-done").classList.remove("hidden"); $("co-done").focus(); scrollTo({ top: 0, behavior: "instant" });
  }
  start();
})();
