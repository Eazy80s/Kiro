/* E-Ink-Pager für den Studien-Tracker (E-Ink).
   Zeigt die Übersicht als große, einzeln durchblätterbare Seiten.
   Bewusst in alt-kompatiblem JavaScript (var, function, keine ?? / ?. ),
   damit es auch auf alten E-Ink-Browsern (z. B. Kindle) läuft. */
(function () {
  "use strict";

  // Nur im E-Ink-Theme aktiv.
  function einkActive() {
    return document.documentElement.getAttribute("data-theme") === "eink";
  }

  function pages() {
    var dash = document.getElementById("dashboard");
    if (!dash) return [];
    var all = dash.querySelectorAll("[data-eink-page]");
    var out = [];
    for (var i = 0; i < all.length; i++) {
      // Leere/ausgeblendete Seiten (z. B. kein Prüfungstermin) überspringen.
      var el = all[i];
      if (el.offsetParent === null && el.getAttribute("data-eink-force") !== "1") {
        // offsetParent null = display:none; aber die Countdown-Karte hat immer Inhalt.
      }
      out.push(el);
    }
    return out;
  }

  var current = 0;

  function show(index) {
    var list = pages();
    if (list.length === 0) return;
    if (index < 0) index = 0;
    if (index > list.length - 1) index = list.length - 1;
    current = index;
    for (var i = 0; i < list.length; i++) {
      if (i === current) {
        list[i].removeAttribute("data-eink-hidden");
      } else {
        list[i].setAttribute("data-eink-hidden", "1");
      }
    }
    var label = document.getElementById("eink-pager-label");
    if (label) {
      var name = list[current].getAttribute("data-eink-page") || "";
      label.textContent = name + "  (" + (current + 1) + "/" + list.length + ")";
    }
  }

  function wire() {
    var pager = document.getElementById("eink-pager");
    if (!pager) return;

    if (!einkActive()) {
      pager.setAttribute("hidden", "hidden");
      return;
    }
    pager.removeAttribute("hidden");

    var prev = pager.querySelector("[data-eink-prev]");
    var next = pager.querySelector("[data-eink-next]");
    if (prev) prev.onclick = function () { show(current - 1); };
    if (next) next.onclick = function () { show(current + 1); };

    show(current);
  }

  // Beim Laden und wenn das Dashboard neu gerendert wird, Seiten neu aufbauen.
  function init() {
    wire();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Öffentlicher Haken, damit app.js nach renderDashboard() neu einblenden kann.
  window.einkPagerRefresh = function () {
    if (einkActive()) show(current);
  };
})();
