/* E-Ink-Pager für den Studien-Tracker (E-Ink).
   Zeigt Inhalte des aktiven Tabs als große, einzeln durchblätterbare Seiten.
   Bewusst in alt-kompatiblem JavaScript (var, function, keine ?? / ?. ),
   damit es auch auf alten E-Ink-Browsern (z. B. Kindle) läuft. */
(function () {
  "use strict";

  function einkActive() {
    return document.documentElement.getAttribute("data-theme") === "eink";
  }

  // Das gerade sichtbare Tab-Panel.
  function activePanel() {
    return document.querySelector(".tab-panel.active");
  }

  // Seiten des aktiven Panels, nach data-eink-page-Namen gruppiert
  // (mehrere Elemente gleichen Namens = EINE Seite).
  function pageGroups() {
    var panel = activePanel();
    if (!panel) return [];
    var all = panel.querySelectorAll("[data-eink-page]");
    var order = [];
    var byName = {};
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
    var pager = document.getElementById("eink-pager");

    // Kein Pager, wenn der Tab keine Seiten hat (z. B. Module vor Umbau).
    if (!einkActive() || groups.length === 0) {
      if (pager) pager.setAttribute("hidden", "hidden");
      return;
    }
    if (pager) pager.removeAttribute("hidden");

    if (index < 0) index = 0;
    if (index > groups.length - 1) index = groups.length - 1;
    current = index;

    for (var g = 0; g < groups.length; g++) {
      var els = groups[g].els;
      for (var e = 0; e < els.length; e++) {
        if (g === current) els[e].removeAttribute("data-eink-hidden");
        else els[e].setAttribute("data-eink-hidden", "1");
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
    var prev = pager.querySelector("[data-eink-prev]");
    var next = pager.querySelector("[data-eink-next]");
    if (prev) prev.onclick = function () { show(current - 1); };
    if (next) next.onclick = function () { show(current + 1); };

    // Beim Tab-Wechsel wieder auf Seite 1 und neu aufbauen.
    var tabs = document.querySelectorAll(".tab-btn");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        // Nach dem Umschalten (app.js setzt .active) neu rendern.
        setTimeout(function () { current = 0; show(0); }, 0);
      });
    }

    show(current);
  }

  function init() { wire(); }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }

  // Haken für app.js: nach renderDashboard() aktuelle Seite neu einblenden.
  window.einkPagerRefresh = function () {
    if (einkActive()) show(current);
  };
})();
