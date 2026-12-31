/* Content follows the scroll both ways: it fades up as it rises from the bottom of the screen, and back down when you scroll up.
   It eases toward the scroll position, so a fast flick still shows it moving.
   Follow([[selector, options], ...]). Distances are shares of the screen height:
   rise  how far it travels          from, ramp  where the fade starts, and how long it lasts
   lag   later toward the right      floor       lowest opacity, for buttons
   by    moves with another element  draw        sets --p from 0 to 1 and leaves the rest to the styles */
window.Follow = (function () {
  "use strict";
  var root = document.documentElement, view = window.visualViewport, items = [], awake = false, last = 0;
  var lifts = Boolean(window.CSS && CSS.supports && CSS.supports("translate", "0 1px"));

  function clamp01(x) { return Math.max(0, Math.min(1, x)); }

  function update(now, jump) {
    var vh = Math.max(window.innerHeight, root.clientHeight), y = window.scrollY, left = root.scrollHeight - vh - y;
    var zoomed = view && view.scale > 1.02; /* an iPhone shrinks innerHeight while zoomed in */
    var dt = Math.min(64, Math.max(1, now - last)), moving = false;
    last = now;
    items.map(function (k) {
      var r = k.lead.el.getBoundingClientRect();
      return { top: r.top - k.lead.y, left: Math.max(0, r.left) / root.clientWidth };
    }).forEach(function (at, i) {
      var k = items[i], from = vh * (k.from - k.lag * at.left), to = Math.max(from - vh * k.ramp, at.top - left), p = 1;
      from = Math.max(from, to + 1);
      /* What shows on the first screen, or can't rise higher at the end of the page, is complete there. */
      if (!zoomed && at.top + y >= vh && !k.el.contains(document.activeElement)) p = clamp01((from - at.top) / (from - to));
      if (k.p < 0 || jump) k.p = p;
      else k.p += (p - k.p) * (1 - Math.exp(-dt / (p < k.p ? 70 : 150 + 130 * clamp01(at.top / vh)))); /* quicker out: it is about to leave the screen */
      if (Math.abs(p - k.p) < .003) k.p = p; else moving = true;
      var s = k.el.style, o = k.p * k.p * (3 - 2 * k.p), rest = k.p === 1, key = rest ? "1" : o.toFixed(3);
      if (key === k.key) return;
      k.key = key;
      if (k.draw) { s.setProperty("--p", key); return; }
      k.y = rest || !lifts ? 0 : (1 - o) * k.rise * vh;
      s.opacity = rest ? "" : (k.floor + (1 - k.floor) * o).toFixed(3);
      s.translate = rest ? "" : "0 " + k.y.toFixed(1) + "px";
      if (k.blur) s.filter = rest ? "" : "blur(" + ((1 - o) * k.blur).toFixed(2) + "px)";
      s.willChange = rest || !o ? "" : "opacity,translate"; /* only while moving, to save memory on phones */
    });
    return moving;
  }
  function tick(now) { awake = update(now, false); if (awake) requestAnimationFrame(tick); }
  function wake() { if (!awake) { awake = true; last = performance.now(); requestAnimationFrame(tick); } }

  function Follow(groups) {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    groups.forEach(function (g) {
      var o = g[1];
      Array.prototype.forEach.call(document.querySelectorAll(g[0]), function (el) {
        var k = { el: el, rise: o.rise || 0, from: o.from || 1, ramp: o.ramp || .3, lag: o.lag || 0, blur: o.blur || 0, floor: o.floor || 0, draw: o.draw, p: -1, y: 0 };
        k.lead = o.by && items.filter(function (j) { return j.el === document.querySelector(o.by); })[0] || k;
        el.setAttribute("data-follow", "");
        items.push(k);
      });
    });
    ["scroll", "resize", "focusin", "pageshow"].forEach(function (e) { window.addEventListener(e, wake, { passive: true }); });
    if (view) view.addEventListener("resize", wake);
    if (window.ResizeObserver) new ResizeObserver(wake).observe(document.body); /* an opened question moves everything below it */
    wake();
  }
  Follow.settle = function () { update(performance.now(), true); };
  return Follow;
})();
