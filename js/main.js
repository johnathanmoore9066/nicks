/* Nick's House of Pizza — scroll orchestration */
(function () {
  "use strict";

  document.body.classList.add("has-js");

  var prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var container = document.querySelector("[data-scroll-container]");
  var header = document.getElementById("site-header");
  var loader = document.getElementById("loader");
  var navToggle = document.getElementById("nav-toggle");
  var menuIndex = document.getElementById("menu-index");
  var menuSection = document.getElementById("menu");
  var indexLinks = menuIndex ? [].slice.call(menuIndex.querySelectorAll("a")) : [];
  var indexBar = menuIndex ? menuIndex.querySelector("ol") : null;

  var scroll = null;
  var isSmooth = false;
  var lastY = 0;
  var activeId = null;

  /* Layout measurements (offsetTop-style positions are unaffected by
     Locomotive's transform, so rect.top + lastY is stable in both modes) */
  var marks = { groups: [], menuTop: 0, menuBottom: 0, indexTop: 0, indexH: 0 };

  function rectTop(el) {
    return el.getBoundingClientRect().top + lastY;
  }

  function measure() {
    if (!menuSection || !menuIndex) return;
    marks.menuTop = rectTop(menuSection);
    marks.menuBottom = marks.menuTop + menuSection.offsetHeight;

    /* Measure the index at rest (without our pin transform) */
    var prev = menuIndex.style.transform;
    menuIndex.style.transform = "";
    marks.indexTop = rectTop(menuIndex);
    marks.indexH = menuIndex.offsetHeight;
    menuIndex.style.transform = prev;

    marks.groups = indexLinks.map(function (link) {
      var target = document.querySelector(link.getAttribute("href"));
      return target ? { id: target.id, top: rectTop(target), link: link } : null;
    }).filter(Boolean);

    onY(lastY);
  }

  /* ---------- Per-frame scroll reactions ---------- */
  function onY(y) {
    lastY = y;
    header.classList.toggle("is-scrolled", y > 60);
    trackActiveGroup(y);
    pinIndex(y);
  }

  function trackActiveGroup(y) {
    if (!marks.groups.length) return;
    var probe = y + window.innerHeight * 0.35;
    var current = null;
    for (var i = 0; i < marks.groups.length; i++) {
      if (marks.groups[i].top <= probe) current = marks.groups[i];
    }
    var id = current ? current.id : null;
    if (id === activeId) return;
    activeId = id;

    indexLinks.forEach(function (link) { link.classList.remove("is-active"); });
    if (current) {
      current.link.classList.add("is-active");
      /* Keep the active chip visible when the index is a horizontal bar */
      if (indexBar && indexBar.scrollWidth > indexBar.clientWidth + 4) {
        var l = current.link;
        indexBar.scrollTo({
          left: l.offsetLeft - indexBar.clientWidth / 2 + l.offsetWidth / 2,
          behavior: prefersReduced ? "auto" : "smooth"
        });
      }
    }
  }

  /* Smooth mode pins the menu index by hand — CSS sticky can't work
     inside Locomotive's transformed container */
  function pinIndex(y) {
    if (!isSmooth || !menuIndex || !marks.indexH) return;
    var desiredTop = window.innerWidth > 1100 ? 110 : 66;
    var maxShift = marks.menuBottom - marks.indexTop - marks.indexH - 40;
    if (maxShift <= 0) { menuIndex.style.transform = ""; return; }
    var shift = desiredTop - (marks.indexTop - y);
    shift = Math.max(0, Math.min(shift, maxShift));
    menuIndex.style.transform = shift > 0 ? "translate3d(0," + shift + "px,0)" : "";
  }

  /* ---------- Locomotive ---------- */
  function initScroll() {
    scroll = new LocomotiveScroll({
      el: container,
      smooth: !prefersReduced,
      lerp: 0.085,
      multiplier: 1,
      tablet: { smooth: false },
      smartphone: { smooth: false }
    });

    isSmooth = document.documentElement.classList.contains("has-scroll-smooth");
    window.nicksScroll = scroll;

    /* Primary driver: Locomotive's scroll event fires inside its own
       render tick, so writes here land in the same paint as the
       container transform — anything else makes the pinned index lag
       a frame behind and jitter */
    scroll.on("scroll", function (args) {
      if (args && args.scroll) onY(args.scroll.y);
    });

    /* Fallback poll: covers programmatic jumps (scrollTo with zero
       duration) and native mode, where the event can stay silent */
    var seenY = -1;
    (function frame() {
      var y;
      if (isSmooth && scroll.scroll && scroll.scroll.instance) {
        y = scroll.scroll.instance.scroll.y;
      } else {
        y = window.scrollY;
      }
      if (typeof y === "number" && Math.abs(y - seenY) > 0.5) {
        seenY = y;
        onY(y);
      }
      requestAnimationFrame(frame);
    })();
  }

  /* ---------- Anchor navigation ---------- */
  function scrollToTarget(target) {
    var offset = -80;
    if (isSmooth && scroll) {
      scroll.scrollTo(target, { offset: offset, duration: 1100, easing: [0.16, 1, 0.3, 1] });
    } else {
      window.scrollTo({
        top: Math.max(0, rectTop(target) + offset),
        behavior: prefersReduced ? "auto" : "smooth"
      });
    }
  }

  document.addEventListener("click", function (e) {
    var link = e.target.closest("[data-scrollto]");
    if (!link) return;
    var target = document.querySelector(link.getAttribute("href"));
    if (!target) return;
    e.preventDefault();
    var wasOpen = document.body.classList.contains("nav-open");
    closeNav();
    /* Wait for the overlay to fade before travelling */
    setTimeout(function () { scrollToTarget(target); }, wasOpen ? 350 : 0);
  });

  /* ---------- Mobile nav ---------- */
  function closeNav() {
    document.body.classList.remove("nav-open");
    if (navToggle) navToggle.setAttribute("aria-expanded", "false");
  }
  if (navToggle) {
    navToggle.addEventListener("click", function () {
      var open = document.body.classList.toggle("nav-open");
      navToggle.setAttribute("aria-expanded", String(open));
    });
  }

  /* ---------- Loader ---------- */
  var loadedAt = performance.now();
  function reveal() {
    var wait = Math.max(0, 1050 - (performance.now() - loadedAt));
    setTimeout(function () {
      document.body.classList.add("is-loaded");
      if (scroll) scroll.update();
      measure();
      setTimeout(function () { if (loader) loader.remove(); }, 900);
    }, wait);
  }

  /* ---------- Boot ---------- */
  function boot() {
    initScroll();
    measure();

    window.addEventListener("load", reveal);
    if (document.readyState === "complete") reveal();

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(function () {
        if (scroll) scroll.update();
        measure();
      });
    }

    var resizeTimer;
    window.addEventListener("resize", function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (scroll) scroll.update();
        measure();
      }, 200);
    });
  }

  var yearEl = document.getElementById("year");
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
