// iOS 风格动效:弹簧渐显、毛玻璃标题栏、大标题折叠、书封 3D 倾斜、阅读进度
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var doc = document.documentElement;

  // 1. 滚动渐显(同屏元素依次错开)
  var items = [].slice.call(document.querySelectorAll(".reveal"));
  if ("IntersectionObserver" in window && !reduce) {
    var batch = 0, timer;
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (!e.isIntersecting) return;
        e.target.style.transitionDelay = batch++ * 90 + "ms";
        e.target.classList.add("in");
        io.unobserve(e.target);
      });
      clearTimeout(timer);
      timer = setTimeout(function () { batch = 0; }, 120);
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.04 });
    items.forEach(function (el) { io.observe(el); });
  } else {
    items.forEach(function (el) { el.classList.add("in"); });
  }

  // 2. 滚动联动:毛玻璃栏 / 报头大标题收进顶栏 / 阅读进度
  var bar = document.querySelector(".bar");
  var plate = document.querySelector(".plate");
  var prog = document.querySelector(".progress");
  var isPost = !!document.querySelector(".post .prose");
  var ticking = false;
  function update() {
    var y = window.scrollY || 0;
    bar.classList.toggle("solid", y > 6);
    if (plate) {
      var h = plate.offsetHeight + 30;
      var t = Math.max(0, Math.min(1, y / h));
      document.body.classList.toggle("title-in-bar", t > 0.8);
      if (!reduce) {
        // 下拉时橡皮筋放大,上滑时缩小淡出 —— 类似 iOS 大标题
        var s = y < 0 ? 1 + Math.min(-y, 140) / 700 : 1 - t * 0.12;
        plate.style.transform = "translateY(" + (y > 0 ? t * 18 : 0).toFixed(1) + "px) scale(" + s.toFixed(4) + ")";
        plate.style.opacity = (1 - t * 0.9).toFixed(3);
      }
    }
    if (prog && isPost) {
      var max = doc.scrollHeight - window.innerHeight;
      prog.style.transform = "scaleX(" + (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0) + ")";
    }
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();

  // 3. 书封跟随指针 3D 倾斜(仅桌面)
  if (!reduce && window.matchMedia("(hover: hover)").matches) {
    [].forEach.call(document.querySelectorAll(".tilt"), function (el) {
      el.addEventListener("pointermove", function (e) {
        var r = el.getBoundingClientRect();
        var x = (e.clientX - r.left) / r.width - 0.5;
        var y = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty("--ry", (x * 16).toFixed(2) + "deg");
        el.style.setProperty("--rx", (-y * 12).toFixed(2) + "deg");
      });
      el.addEventListener("pointerleave", function () {
        el.style.setProperty("--ry", "0deg");
        el.style.setProperty("--rx", "0deg");
      });
    });
  }
})();

// 长文目录:当前章节高亮 / 进度环 / iOS 底部抽屉(可下拉关闭)
(function () {
  var toc = document.getElementById("toc");
  if (!toc) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var mobile = window.matchMedia("(max-width: 1199.98px)");
  var doc = document.documentElement;
  var fab = document.querySelector(".toc-fab");
  var cur = document.querySelector(".fab-cur");
  var ring = document.querySelector(".ring");
  var list = toc.querySelector(".toc-list");
  var links = [].slice.call(toc.querySelectorAll("a[data-id]"));
  var heads = links.map(function (a) { return document.getElementById(a.dataset.id); });
  function topOf(h) { return h.getBoundingClientRect().top + window.scrollY; }

  var active = -1, ticking = false;
  function update() {
    ticking = false;
    var y = window.scrollY, i = -1;
    for (var k = 0; k < heads.length; k++) if (heads[k].getBoundingClientRect().top <= 110) i = k;
    if (i !== active) {
      if (links[active]) links[active].classList.remove("active");
      active = i;
      var a = links[i];
      if (a) {
        a.classList.add("active");
        // 桌面侧栏:让当前项保持在可视范围
        if (!mobile.matches) {
          var r = a.offsetTop - list.offsetTop, h = toc.clientHeight;
          if (r < toc.scrollTop + 40 || r > toc.scrollTop + h - 60) toc.scrollTo({ top: r - h / 3, behavior: reduce ? "auto" : "smooth" });
        }
      }
      // 抽屉按钮显示当前章节(优先显示章,而不是部分)
      var label = "导读";
      for (var j = i; j >= 0; j--) { label = links[j].textContent; if (links[j].parentNode.classList.contains("lv3")) break; }
      if (cur) cur.textContent = label;
    }
    if (ring) {
      var max = doc.scrollHeight - window.innerHeight;
      ring.style.strokeDashoffset = String(100 - (max > 0 ? Math.min(1, y / max) : 0) * 100);
    }
    if (fab) fab.classList.toggle("show", y > 360);
  }
  window.addEventListener("scroll", function () { if (!ticking) { ticking = true; requestAnimationFrame(update); } }, { passive: true });
  update();

  // ---- 抽屉开关 ----
  function open() {
    document.body.classList.add("sheet-open");
    fab.setAttribute("aria-expanded", "true");
    doc.style.overflow = "hidden";
    var a = links[active];
    if (a) list.scrollTop = a.offsetTop - list.offsetTop - list.clientHeight / 3;
  }
  function close() {
    document.body.classList.remove("sheet-open");
    fab.setAttribute("aria-expanded", "false");
    doc.style.overflow = "";
  }
  if (fab) fab.addEventListener("click", open);
  [].forEach.call(document.querySelectorAll("[data-close]"), function (el) { el.addEventListener("click", close); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });

  links.forEach(function (a, i) {
    a.addEventListener("click", function (e) {
      e.preventDefault();
      var go = function () {
        var target = topOf(heads[i]) - 76, dist = target - window.scrollY;
        // 远距离:先瞬移到附近,最后一段再平滑滚动,避免长时间滚动
        if (!reduce && Math.abs(dist) > 1600) window.scrollTo(0, target - Math.sign(dist) * 500);
        window.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
        history.replaceState(null, "", "#" + a.dataset.id);
      };
      if (mobile.matches && document.body.classList.contains("sheet-open")) { close(); setTimeout(go, 260); } else go();
    });
  });

  // ---- 下拉关闭(跟手 + 速度判断,类似 iOS sheet) ----
  var startY = 0, lastY = 0, lastT = 0, v = 0, dragging = false;
  function down(e) {
    if (!mobile.matches || e.target.closest("button")) return;
    dragging = true; startY = lastY = e.clientY; lastT = e.timeStamp; v = 0;
    toc.classList.add("dragging");
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function move(e) {
    if (!dragging) return;
    var dy = e.clientY - startY;
    var dt = e.timeStamp - lastT;
    if (dt > 0) v = (e.clientY - lastY) / dt;
    lastY = e.clientY; lastT = e.timeStamp;
    toc.style.transform = "translateY(" + (dy > 0 ? dy : dy * 0.2) + "px)"; // 上拉有阻尼
  }
  function up(e) {
    if (!dragging) return;
    dragging = false;
    toc.classList.remove("dragging");
    var dy = e.clientY - startY;
    toc.style.transform = "";
    if (dy > 110 || v > 0.6) close();
  }
  [toc.querySelector(".sheet-grab"), toc.querySelector(".toc-head")].forEach(function (h) {
    if (!h) return;
    h.addEventListener("pointerdown", down);
    h.addEventListener("pointermove", move);
    h.addEventListener("pointerup", up);
    h.addEventListener("pointercancel", up);
  });
})();

// 问候语 / 封面视差 / 陀螺仪倾斜
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 1. 按时间问候
  var g = document.querySelector(".greet");
  if (g) {
    var h = new Date().getHours();
    var w = h < 5 ? "夜深了" : h < 11 ? "早安" : h < 13 ? "午安" : h < 18 ? "下午好" : "晚上好";
    g.textContent = w + (g.dataset.book ? "。今日书目 " + g.dataset.book : "");
  }

  if (reduce) return;

  // 2. 封面区滚动视差
  var hero = document.querySelector(".hero");
  if (hero) {
    var t = false;
    var onScroll = function () {
      t = false;
      var y = window.scrollY;
      if (y < hero.offsetTop + hero.offsetHeight) hero.style.setProperty("--py", String(Math.max(0, y - hero.offsetTop + 200)));
    };
    window.addEventListener("scroll", function () { if (!t) { t = true; requestAnimationFrame(onScroll); } }, { passive: true });
    onScroll();
  }

  // 3. 手机倾斜时,立体书跟着转(安卓无需授权;iOS 需要授权,这里不打扰)
  var tilts = [].slice.call(document.querySelectorAll(".tilt"));
  if (tilts.length && !window.matchMedia("(hover: hover)").matches && window.DeviceOrientationEvent &&
      typeof DeviceOrientationEvent.requestPermission !== "function") {
    var pending = null;
    window.addEventListener("deviceorientation", function (e) {
      if (e.gamma == null) return;
      if (!pending) requestAnimationFrame(function () {
        var ry = Math.max(-14, Math.min(14, pending.gamma / 2.5));
        var rx = Math.max(-8, Math.min(8, (pending.beta - 50) / -5));
        tilts.forEach(function (el) { el.style.setProperty("--ry", ry.toFixed(2) + "deg"); el.style.setProperty("--rx", rx.toFixed(2) + "deg"); });
        pending = null;
      });
      pending = { gamma: e.gamma, beta: e.beta || 50 };
    }, { passive: true });
  }
})();
