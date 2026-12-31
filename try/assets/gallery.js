/* Swipeable photo strip and full-screen viewer, used by both pages. */
(function () {
  "use strict";
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  var EASE = "cubic-bezier(.22,1,.36,1)";

  function make(tag, cls, label, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (tag === "button") e.type = "button";
    if (label) e.setAttribute("aria-label", label);
    if (text) e.textContent = text;
    return e;
  }

  function slideTo(box, left, smooth) {
    box.scrollTo({ left: Math.max(0, left), behavior: smooth && !calm.matches ? "smooth" : "auto" });
  }

  /* The browser follows the finger; this tracks the centred photo and loads only its neighbours. */
  function Strip(stage, photos, onChange) {
    var total = photos.length, index = 0, width = 0, centers = [], gliding = false, live = false, settle, frame = 0;

    var slides = photos.map(function (p) {
      var slide = make("div", "slide"), ph = make("div", "pic"), img = make("img");
      ph.style.setProperty("--r", p.r);
      img.alt = p.alt || p.caption;
      img.draggable = false;
      img.decoding = "async";
      ph.appendChild(img);
      slide.appendChild(ph);
      stage.appendChild(slide);
      var s = { slide: slide, ph: ph, img: img, photo: p, full: false, preview: false };
      img.onload = function () { if (s.full) ph.classList.add("ready"); };
      img.onerror = function () { s.full = false; };
      return s;
    });

    function load(s) {
      if (s.full) return;
      s.full = true;
      s.img.src = s.photo.src;
    }

    function unload(s) {
      s.full = false;
      s.ph.classList.remove("ready");
      s.img.removeAttribute("src");
    }

    function loadAround() {
      load(slides[index]);
      slides.forEach(function (s, i) {
        var away = Math.abs(i - index);
        if (away < 9 && !s.preview) {
          s.preview = true;
          s.ph.style.backgroundImage = 'url("' + s.photo.thumb + '")';
        }
        if (away < 3) load(s);
        else if (away > 5 && s.full) unload(s); /* older iPhones reload the page when too many photos stay decoded */
      });
    }

    function select(i) {
      index = i;
      if (live) loadAround();
      onChange(i);
    }

    function measure() {
      width = stage.clientWidth;
      centers = slides.map(function (s) { return s.slide.offsetLeft + s.slide.offsetWidth / 2; });
    }

    function center(smooth) { slideTo(stage, centers[index] - width / 2, smooth); }

    function resync() {
      if (!stage.clientWidth) return;
      var was = centers[index];
      measure();
      if (was !== centers[index]) center(false);
    }

    function go(i, smooth) {
      i = (i + total) % total;
      gliding = Boolean(smooth) && Math.abs(i - index) < 3 && !calm.matches;
      if (!width) measure();
      select(i);
      center(gliding);
    }

    function detect() {
      if (stage.clientWidth !== width) { resync(); return; }
      var x = stage.scrollLeft + width / 2, i = index;
      while (i < total - 1 && Math.abs(centers[i + 1] - x) < Math.abs(centers[i] - x)) i++;
      while (i > 0 && Math.abs(centers[i - 1] - x) < Math.abs(centers[i] - x)) i--;
      if (i !== index) select(i);
    }

    stage.addEventListener("scroll", function () {
      clearTimeout(settle);
      settle = setTimeout(function () { gliding = false; detect(); }, 140);
      if (!gliding && !frame) frame = requestAnimationFrame(function () { frame = 0; detect(); });
    }, { passive: true });
    stage.addEventListener("pointerdown", function () { gliding = false; }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(resync).observe(stage);
    else window.addEventListener("resize", resync);

    return {
      slides: slides,
      go: go,
      resync: resync,
      index: function () { return index; },
      start: function () { live = true; loadAround(); }
    };
  }

  function Thumbs(box, photos, pick) {
    var current;
    var buttons = photos.map(function (p, i) {
      var b = make("button", "", "Photo " + (i + 1) + ": " + p.caption), img = make("img");
      img.loading = "lazy"; /* before src, or Safari downloads every photo at once */
      img.alt = "";
      img.src = p.thumb;
      b.appendChild(img);
      b.addEventListener("click", function () { pick(i); });
      box.appendChild(b);
      return b;
    });
    return function mark(i, smooth) {
      if (current) {
        current.classList.remove("on");
        current.removeAttribute("aria-current");
      }
      current = buttons[i];
      current.classList.add("on");
      current.setAttribute("aria-current", "true");
      slideTo(box, current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2, smooth);
    };
  }

  /* opts: origin(i) returns the element a photo opens from, thumbs adds a strip, onChange(i) follows along. */
  function Viewer(photos, opts) {
    var box = make("dialog", "pv" + (opts.thumbs ? " has-thumbs" : ""), "Photo viewer");
    var top = make("div", "pv-top"), count = make("span", "pv-count"), shut = make("button", "pv-close", "Close", "✕");
    var stage = make("div", "strip pv-stage"), foot = make("div", "pv-foot"), bar = make("div", "pv-bar");
    var prev = make("button", "", "Previous photo", "‹"), caption = make("p"), next = make("button", "", "Next photo", "›");
    var strip, mark, opener, shown = false, playing = [], finish = null, x0 = 0, y0 = 0, drag = 0, dragged = 0;

    count.setAttribute("aria-live", "polite");
    [[top, count], [top, shut], [bar, prev], [bar, caption], [bar, next], [foot, bar], [box, top], [box, stage], [box, foot]]
      .forEach(function (pair) { pair[0].appendChild(pair[1]); });

    function build() {
      document.body.appendChild(box);
      strip = Strip(stage, photos, function (i) {
        count.textContent = (i + 1) + " / " + photos.length;
        caption.textContent = photos[i].caption;
        if (mark) mark(i, true);
        if (opts.onChange) opts.onChange(i);
      });
      if (opts.thumbs) {
        var row = make("div", "pv-thumbs");
        foot.appendChild(row);
        mark = Thumbs(row, photos, function (i) { strip.go(i, true); });
      }
    }

    function play(target, frames, timing) {
      var a = target.animate(frames, timing);
      playing.push(a);
      return a;
    }

    /* Grows the photo out of its tile, or shrinks it back, without ever stretching it. */
    function morph(closing, done) {
      playing.forEach(function (a) { a.cancel(); });
      playing = [];
      var s = strip.slides[strip.index()], tile = opts.origin(strip.index());
      var moved = s.ph.style.transform || "none", shade = box.style.backgroundColor || "rgb(20,18,15)";
      s.ph.style.transform = "";
      if (calm.matches || !box.animate) { if (done) done(); return; }
      var big = s.ph.getBoundingClientRect(), small = tile.getBoundingClientRect();
      var timing = { duration: closing ? 230 : 340, easing: EASE, fill: closing ? "both" : "backwards" };
      var clear = { backgroundColor: "rgba(20,18,15,0)" }, dark = { backgroundColor: shade };
      var frames = [{ opacity: 0 }, { opacity: 1 }];
      if (small.width && small.bottom > 0 && small.top < window.innerHeight) {
        var k = Math.max(small.width / big.width, small.height / big.height), pos = s.photo.pos || [0.5, 0.5];
        var ox = (small.width - big.width * k) * pos[0], oy = (small.height - big.height * k) * pos[1];
        var cut = [-oy / k, big.width - (small.width - ox) / k, big.height - (small.height - oy) / k, -ox / k];
        frames = [{
          transform: "translate(" + (small.left + ox - big.left) + "px," + (small.top + oy - big.top) + "px) scale(" + k + ")",
          clipPath: "inset(" + cut.map(function (v) { return v.toFixed(2) + "px"; }).join(" ") + " round " + (18 / k).toFixed(1) + "px)"
        }, { transform: moved, clipPath: "inset(0px 0px 0px 0px round 0px)" }];
      }
      play(s.ph, closing ? frames.reverse() : frames, timing);
      var fade = play(box, closing ? [dark, clear] : [clear, dark], timing);
      if (done) {
        fade.onfinish = done;
        setTimeout(done, timing.duration + 120);
      }
    }

    function show(i) {
      if (shown) return;
      if (finish) finish();
      var first = !strip;
      if (first) build();
      opener = document.activeElement;
      shown = true;
      box.classList.remove("bare");
      document.documentElement.classList.add("pv-lock");
      if (box.showModal) box.showModal();
      else { box.setAttribute("open", ""); shut.focus(); }
      strip.resync();
      strip.go(i);
      if (first) strip.start();
      if (mark) mark(i, false);
      morph(false);
    }

    function hide() {
      if (!shown) return;
      shown = false;
      box.classList.add("leaving");
      document.documentElement.classList.remove("pv-lock");
      finish = function () {
        if (!finish) return;
        finish = null;
        playing.forEach(function (a) { a.cancel(); });
        playing = [];
        box.classList.remove("leaving");
        box.style.backgroundColor = "";
        if (box.close) box.close();
        else box.removeAttribute("open");
        var tile = opts.origin(strip.index());
        (tile.tabIndex >= 0 ? tile : opener).focus({ preventScroll: true });
      };
      morph(true, finish);
    }

    shut.addEventListener("click", hide);
    prev.addEventListener("click", function () { strip.go(strip.index() - 1, true); });
    next.addEventListener("click", function () { strip.go(strip.index() + 1, true); });
    box.addEventListener("cancel", function (e) { e.preventDefault(); hide(); });
    box.addEventListener("close", hide);
    box.addEventListener("keydown", function (e) {
      if (e.key === "Escape") hide();
      else if (e.key === "ArrowLeft") strip.go(strip.index() - 1, true);
      else if (e.key === "ArrowRight") strip.go(strip.index() + 1, true);
      else return;
      e.preventDefault();
    });
    stage.addEventListener("click", function () { if (Date.now() - dragged > 400) box.classList.toggle("bare"); });

    /* While pinched in, one finger moves around the photo instead of closing it. */
    function zoomed() { return Boolean(window.visualViewport) && window.visualViewport.scale > 1.02; }
    if (window.visualViewport) window.visualViewport.addEventListener("resize", function () { stage.style.touchAction = zoomed() ? "auto" : ""; });

    /* Pulling the photo up or down closes it; sideways swipes stay with the browser. */
    stage.addEventListener("pointerdown", function (e) {
      drag = e.pointerType === "touch" && e.isPrimary && !zoomed() ? 1 : 0;
      x0 = e.clientX;
      y0 = e.clientY;
    }, { passive: true });
    stage.addEventListener("pointermove", function (e) {
      if (!drag || !shown) return;
      var dx = e.clientX - x0, dy = e.clientY - y0, far = Math.abs(dy);
      if (drag === 1) {
        if (far < 12 && Math.abs(dx) < 12) return;
        drag = far > Math.abs(dx) ? 2 : 0;
        if (!drag) return;
      }
      var ph = strip.slides[strip.index()].ph, k = 1 - Math.min(0.2, far / 1400);
      ph.style.transform = "translate(" + (dx * 0.3 + ph.offsetWidth * (1 - k) / 2) + "px," + (dy + ph.offsetHeight * (1 - k) / 2) + "px) scale(" + k + ")";
      box.style.backgroundColor = "rgba(20,18,15," + Math.max(0.35, 1 - far / 500).toFixed(3) + ")";
    }, { passive: true });
    function release(e) {
      if (drag === 2 && shown) {
        dragged = Date.now();
        var ph = strip.slides[strip.index()].ph, from = ph.style.transform;
        if (e.type === "pointerup" && Math.abs(e.clientY - y0) > 90) hide();
        else {
          ph.style.transform = box.style.backgroundColor = "";
          if (ph.animate) ph.animate([{ transform: from }, { transform: "none" }], { duration: 260, easing: EASE });
        }
      }
      drag = 0;
    }
    stage.addEventListener("pointerup", release);
    stage.addEventListener("pointercancel", release);

    return { show: show };
  }

  window.PhotoGallery = { Strip: Strip, Thumbs: Thumbs, Viewer: Viewer };
})();
