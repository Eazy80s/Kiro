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

  // Seiten nach Namen gruppieren: mehrere Elemente mit demselben
  // data-eink-page-Wert gehören zu EINER Seite und werden zusammen gezeigt.
  function pageGroups() {
    var dash = document.getElementById("dashboard");
    if (!dash) return [];
    var all = dash.querySelectorAll("[data-eink-page]");
    var order = [];      // Reihenfolge der Seitennamen
    var byName = {};      // Name -> Liste der Elemente
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      var name = el.getAttribute("data-eink-page") || "";
      if (!byName.hasOwnProperty(name)) { byName[name] = []; order.push(name); }
      byName[name].push(el);
    }
    var groups = [];
    for (var k = 0; k < order.length; k++) {
      groups.push({ name: order[k], els: byName[order[k]] });
    }
    return groups;
  }

  var current = 0;

  function show(index) {
    var groups = pageGroups();
    if (groups.length === 0) return;
    if (index < 0) index = 0;
    if (index > groups.length - 1) index = groups.length - 1;
    current = index;
    for (var g = 0; g < groups.length; g++) {
      var els = groups[g].els;
      for (var e = 0; e < els.length; e++) {
        if (g === current) {
          els[e].removeAttribute("data-eink-hidden");
        } else {
          els[e].setAttribute("data-eink-hidden", "1");
        }
      }
    }
    var label = document.getElementById("eink-pager-label");
    if (label) {
      label.textContent = groups[current].name + "  (" + (current + 1) + "/" + groups.length + ")";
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
