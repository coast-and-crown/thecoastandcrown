// "Let's chat" button. Opens WhatsApp with the shop's number.
// To change the number, edit it here (country code first, digits only) and in the page footers.
(function () {
  const number = "2250787010270";
  const text = "Hello! I have a question about The Coast & Crown.";
  const a = document.createElement("a");
  a.className = "chat";
  a.href = "https://wa.me/" + number + "?text=" + encodeURIComponent(text);
  a.target = "_blank"; a.rel = "noopener";
  a.setAttribute("aria-label", "Let's chat on WhatsApp");
  a.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5a8.5 8.5 0 0 0-7.4 12.7L3.5 20.5l4.4-1.1A8.5 8.5 0 1 0 12 3.5Z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01" stroke-width="2.4"/></svg><span>Let\'s chat</span>';
  const checkout = /checkout/.test(location.pathname);
  if (checkout) a.classList.add("chat-still");   // never floats over the payment buttons
  (checkout ? document.querySelector("main") : document.body).appendChild(a);
})();
