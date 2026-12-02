// 交互:内容渐显、顶栏出现、阅读进度、返回键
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

  // 悬浮按钮换标题:宽度平滑伸缩,文字淡入上浮(仿 iOS 灵动岛)
  function setLabel(t) {
    if (cur.textContent === t) return;
    if (!mobile.matches || reduce || !fab.offsetWidth) { cur.textContent = t; fab.style.width = ""; return; }
    var from = fab.getBoundingClientRect().width;
    cur.textContent = t;
    fab.style.width = "";
    var to = fab.getBoundingClientRect().width;
    fab.style.width = from + "px";
    void fab.offsetWidth;
    fab.style.width = to + "px";
    cur.classList.remove("swap"); void cur.offsetWidth; cur.classList.add("swap");
  }
  mobile.addEventListener && mobile.addEventListener("change", function () { fab.style.width = ""; });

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
      if (cur) setLabel(label);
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

// 问候语
(function () {
  var g = document.querySelector(".greet");
  if (!g) return;
  var h = new Date().getHours();
  var w = h < 5 ? "夜深了" : h < 11 ? "早安" : h < 13 ? "午安" : h < 18 ? "下午好" : "晚上好";
  var n = +g.dataset.count || 0;
  g.textContent = w + (n ? "，今天有 " + n + " 篇新知" : "");
})();

// 文章里的图表:滚动到时再"生长"出来
(function () {
  var figs = [].slice.call(document.querySelectorAll(".bars, .chart, .rings, .reframe, .timeline"));
  if (!figs.length) return;
  if (!("IntersectionObserver" in window)) { document.documentElement.classList.add("no-io"); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
  }, { rootMargin: "0px 0px -12% 0px" });
  figs.forEach(function (f) { io.observe(f); });
})();

// ========== 文章交互组件 ==========
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var page = location.pathname;
  var store = {
    get: function (k, d) { try { var v = localStorage.getItem(page + "|" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set: function (k, v) { try { localStorage.setItem(page + "|" + k, JSON.stringify(v)); } catch (e) {} }
  };
  function onView(els, fn, once) {
    if (!els.length) return;
    if (!("IntersectionObserver" in window)) { els.forEach(function (el) { fn(el, true); }); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { fn(e.target, e.isIntersecting); if (once !== false && e.isIntersecting) io.unobserve(e.target); });
    }, { rootMargin: "0px 0px -12% 0px" });
    els.forEach(function (el) { io.observe(el); });
  }
  var $$ = function (sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); };

  // 1. 数字滚动:从 0 计到目标值
  onView($$(".numbers b, .delta b, .brow .v"), function (el, vis) {
    if (!vis || reduce) return;
    var text = el.textContent, m = text.match(/\d+(?:\.\d+)?/);
    if (!m) return;
    var target = parseFloat(m[0]), dec = (m[0].split(".")[1] || "").length;
    var pre = text.slice(0, m.index), post = text.slice(m.index + m[0].length), t0 = null;
    function step(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / 1400), e = 1 - Math.pow(1 - k, 3);
      el.textContent = pre + (target * e).toFixed(dec) + post;
      if (k < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
  });

  // 2. 复利计算器
  $$(".compound").forEach(function (box) {
    var r = box.querySelector(".cp-r"), d = box.querySelector(".cp-d");
    var val = box.querySelector(".cp-val"), base = box.querySelector(".cp-base"), pow = box.querySelector(".cp-pow");
    var orate = box.querySelector(".cp-rate"), odays = box.querySelector(".cp-days");
    var line = box.querySelector(".cp-line"), one = box.querySelector(".cp-one");
    function fmt(x) {
      if (x >= 1e6) return x.toExponential(2).replace("e+", "×10^");
      if (x >= 1000) return Math.round(x).toLocaleString("en-US");
      if (x >= 0.01) return x.toFixed(2);
      return x.toPrecision(2);
    }
    function fill(input) { input.style.setProperty("--p", ((input.value - input.min) / (input.max - input.min)) * 100 + "%"); }
    function draw() {
      var rate = parseFloat(r.value) / 100, days = parseInt(d.value, 10);
      var f = Math.pow(1 + rate, days);
      val.textContent = fmt(f);
      base.textContent = (1 + rate).toFixed(3).replace(/0$/, "");
      pow.textContent = days;
      orate.textContent = (rate >= 0 ? "+" : "−") + Math.abs(rate * 100).toFixed(1) + "%";
      odays.textContent = days + " 天";
      box.classList.toggle("down", f < 1);
      var max = Math.max(f, 1) * 1.08, pts = [], n = 80;
      for (var i = 0; i <= n; i++) {
        var y = Math.pow(1 + rate, (days * i) / n);
        pts.push((i / n * 300).toFixed(1) + "," + (110 - (y / max) * 110).toFixed(1));
      }
      line.setAttribute("d", "M" + pts.join(" L"));
      var y1 = (110 - (1 / max) * 110).toFixed(1);
      one.setAttribute("y1", y1); one.setAttribute("y2", y1);
      fill(r); fill(d);
    }
    r.addEventListener("input", draw);
    d.addEventListener("input", draw);
    draw();
  });

  // 3. 翻转卡片
  $$(".flip").forEach(function (card) {
    card.addEventListener("click", function () { card.classList.toggle("flipped"); });
  });

  // 4. 可填写的公式:自动加宽、保存在本机
  $$(".formula.fill").forEach(function (box) {
    var key = "fill:" + (box.dataset.key || ""), slots = $$(".slot", box), saved = store.get(key, []);
    function size(s) { s.style.width = Math.max(3, (s.value || s.placeholder).length + 1.2) + "em"; }
    slots.forEach(function (s, i) {
      if (saved[i]) s.value = saved[i];
      size(s);
      s.addEventListener("input", function () { size(s); store.set(key, slots.map(function (x) { return x.value; })); });
    });
  });

  // 5. 习惯回路:依次点亮(只在可见时运行)
  onView($$(".loop"), function (box, vis) {
    var lis = $$("li", box), ph = $$(".phases span", box);
    if (!vis) { clearInterval(box._t); box._t = null; return; }
    if (reduce || box._t) return;
    var i = 0;
    function tick() {
      lis.forEach(function (li, k) { li.classList.toggle("on", k === i); });
      ph.forEach(function (p, k) { p.classList.toggle("on", k === (i < 2 ? 0 : 1)); });
      i = (i + 1) % lis.length;
    }
    tick();
    box._t = setInterval(tick, 1300);
  }, false);

  // 6. 回形针
  $$(".clipjar").forEach(function (jar) {
    var clips = $$(".clips i", jar), btn = jar.querySelector(".clip-btn"), cnt = jar.querySelector(".clip-count"), n = 0;
    btn.addEventListener("click", function () {
      if (n >= clips.length) { clips.forEach(function (c) { c.classList.remove("moved"); }); n = 0; }
      else { clips[n].classList.add("moved"); n++; }
      cnt.textContent = n + " / " + clips.length;
      btn.textContent = n >= clips.length ? "完成！再来一次" : "打一个电话";
    });
  });

  // 7. 21 天习惯追踪(日期从第一次使用那天算起,保存在本机)
  $$(".tracker").forEach(function (box) {
    var key = "tracker:" + (box.dataset.key || ""), total = parseInt(box.dataset.days || "21", 10);
    var grid = box.querySelector(".tr-grid"), name = box.querySelector(".tr-name");
    var stat = box.querySelector(".tr-stat"), note = box.querySelector(".tr-note");
    var DAY = 864e5;
    function today() { var d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }
    function has(i) { return data.done.indexOf(i) > -1; }
    var data = store.get(key, null) || { start: today(), done: [], name: "" };
    name.value = data.name || "";
    name.addEventListener("input", function () { data.name = name.value; store.set(key, data); });
    function render(popped) {
      var idx = Math.round((today() - data.start) / DAY);
      grid.innerHTML = "";
      for (var i = 0; i < total; i++) {
        var b = document.createElement("button"), day = new Date(data.start + i * DAY), done = has(i);
        b.type = "button";
        b.className = "tr-day" + (done ? " done" : "") + (i === idx ? " is-today" : "") + (i > idx ? " future" : "") + (i < idx && !done ? " missed" : "") + (i === popped && !reduce ? " pop" : "");
        b.innerHTML = "<b>" + (i + 1) + "</b>" + (day.getMonth() + 1) + "/" + day.getDate();
        b.disabled = i > idx;
        b.setAttribute("aria-pressed", done ? "true" : "false");
        b.setAttribute("aria-label", "第 " + (i + 1) + " 天，" + (done ? "已完成" : "未完成"));
        b.dataset.i = i;
        grid.appendChild(b);
      }
      var streak = 0, s = has(idx) ? idx : idx - 1;
      while (s >= 0 && has(s)) { streak++; s--; }
      stat.textContent = "已完成 " + data.done.length + " / " + total + " 天 · 连续 " + streak + " 天";
      var miss1 = idx >= 1 && !has(idx - 1), miss2 = idx >= 2 && !has(idx - 2);
      if (idx >= total) note.textContent = data.done.length >= total * 0.8 ? "21 天结束了。它已经成为你的一部分。" : "21 天结束了。点“重新开始”，再来一轮。";
      else if (data.done.length === 0) note.textContent = "从今天开始。每完成一次，点一下今天的圆圈。";
      else if (miss1 && miss2) note.textContent = "已经错过两次了。没关系，今天就回到正轨。";
      else if (miss1) note.textContent = "昨天错过了一次。记住：永不错过两次。";
      else note.textContent = streak >= 3 ? "保持住。每一次，都是在为想成为的人投票。" : "";
    }
    grid.addEventListener("click", function (e) {
      var b = e.target.closest(".tr-day");
      if (!b || b.disabled) return;
      var i = +b.dataset.i, k = data.done.indexOf(i);
      if (k > -1) data.done.splice(k, 1); else data.done.push(i);
      store.set(key, data);
      render(i);
    });
    box.querySelector(".tr-reset").addEventListener("click", function () {
      if (!window.confirm("清空打卡记录，从今天重新开始？")) return;
      data = { start: today(), done: [], name: name.value };
      store.set(key, data);
      render();
    });
    render();
  });
})();

// ========== iOS 式按键反馈 ==========
// 按下瞬间响应;松手用弹簧回弹;滑动即取消;轻点也会完整播放一次反馈。
(function () {
  if (!window.Element || !Element.prototype.animate) return;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var mq = window.matchMedia("(prefers-color-scheme: dark)");
  var dark = { get matches() { var t = document.documentElement.getAttribute("data-theme"); return t ? t === "dark" : mq.matches; } };

  // 弹簧曲线:模拟阻尼弹簧,生成 CSS linear() 缓动(不支持时退回 cubic-bezier)
  var SPRING = "cubic-bezier(0.34, 1.56, 0.64, 1)";
  try {
    var pts = [], x = 0, v = 0, k = 260, c = 18, dt = 1 / 120;
    for (var i = 0; i <= 60; i++) {
      pts.push(x.toFixed(3));
      for (var j = 0; j < 1; j++) { var a = -k * (x - 1) - c * v; v += a * dt * 1; x += v * dt * 1; }
    }
    pts[pts.length - 1] = "1";
    var lin = "linear(" + pts.join(",") + ")";
    if (window.CSS && CSS.supports("animation-timing-function", lin)) SPRING = lin;
  } catch (e) {}

  // 三类反馈,按顺序匹配(越具体越靠前)
  var TYPES = [
    ["hl", ".toc-list a, .row .press, .post-nav a"],
    ["dim", ".menu-btn, .menu-close, .bar-listen, .st-play, .mt-btn.ghost, .rs-btns button[data-act=reset], .qc-btn, .pl-rate, .pl-close, .card-acts > *, .bar-side, .bar-title, .set-head button, .resume-x, .toc-close, .tr-reset, .more-link, .sections a, .foot-nav a, .kicker a, .brief-more"],
    ["scale", ".drill-btn, .to-opts button, .rs-btns button:not([data-act=reset]), .mt-btn:not(.ghost), .seg-tabs button, .next-card, .fp-item .press, .act, .pl-toggle, .seg button, .set-size button, .resume-go, .read, .clip-btn, .flip, .tr-day, .toc-fab, .story-book, .press, .cta"]
  ];
  var ALL = TYPES.map(function (t) { return t[1]; }).join(", ");
  function typeOf(el) { for (var i = 0; i < TYPES.length; i++) if (el.matches(TYPES[i][1])) return TYPES[i][0]; }

  var cur = null; // { el, type, t0, x, y, anims }
  function down(el, type) {
    var anims = [];
    if (type === "scale") {
      var s = el.matches(".flip, .story-book, .row .press") ? 0.97 : 0.94;
      anims.push(el.animate([{ scale: "1" }, { scale: String(s) }], { duration: reduce ? 0 : 140, easing: "cubic-bezier(0.2, 0, 0, 1)", fill: "forwards" }));
    } else if (type === "dim") {
      anims.push(el.animate([{ opacity: 1 }, { opacity: 0.32 }], { duration: 60, fill: "forwards" }));
    } else if (type === "hl") {
      var bg = getComputedStyle(el).backgroundColor, hl = dark.matches ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.055)";
      anims.push(el.animate([{ backgroundColor: bg }, { backgroundColor: hl }], { duration: 60, fill: "forwards" }));
      el._bg = bg; el._hl = hl;
    }
    return anims;
  }
  function up(p) {
    var el = p.el;
    var done;
    if (p.type === "scale") {
      var from = getComputedStyle(el).scale;
      done = el.animate([{ scale: from === "none" ? "0.95" : from }, { scale: "1" }], { duration: reduce ? 0 : 620, easing: SPRING });
    } else if (p.type === "dim") {
      done = el.animate([{ opacity: 0.32 }, { opacity: 1 }], { duration: 380, easing: "ease-out" });
    } else {
      done = el.animate([{ backgroundColor: el._hl }, { backgroundColor: el._bg }], { duration: 420, easing: "ease-out" });
    }
    p.anims.forEach(function (a) { a.cancel(); });
    return done;
  }
  function release(cancelled) {
    if (!cur) return;
    var p = cur; cur = null;
    var wait = Math.max(0, 110 - (performance.now() - p.t0)); // 轻点时也让按下状态停留片刻
    if (cancelled) wait = 0;
    setTimeout(function () { up(p); }, wait);
  }

  document.addEventListener("pointerdown", function (e) {
    if (e.button > 0) return;
    var el = e.target.closest(ALL);
    if (!el || el.disabled) return;
    if (el.matches(".card .press")) return; // 首页图文卡片点了直接打开,不做按压缩放
    release(true);
    var type = typeOf(el);
    cur = { el: el, type: type, t0: performance.now(), x: e.clientX, y: e.clientY, anims: down(el, type) };
  }, { passive: true });
  document.addEventListener("pointermove", function (e) {
    if (cur && Math.hypot(e.clientX - cur.x, e.clientY - cur.y) > 10) release(true); // 一滑动就取消
  }, { passive: true });
  document.addEventListener("pointerup", function () { release(false); }, { passive: true });
  document.addEventListener("pointercancel", function () { release(true); }, { passive: true });
  window.addEventListener("blur", function () { release(true); });
  window.addEventListener("pagehide", function () { release(true); });

  // 触感:安卓支持网页震动;iPhone 的网页不支持,不会有影响
  function haptic(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 8); } catch (e) {} }
  document.addEventListener("click", function (e) {
    if (e.target.closest(".flip, .tr-day, .clip-btn, .toc-fab")) haptic(8);
  });
  [].forEach.call(document.querySelectorAll(".compound input[type=range]"), function (r) {
    var last = null;
    r.addEventListener("input", function () {
      var tick = r.classList.contains("cp-r") ? Math.round(parseFloat(r.value)) : Math.floor(parseInt(r.value, 10) / 30);
      if (last !== null && tick !== last) haptic(4);
      last = tick;
    });
  });
})();

// ========== 阅读设置 + 续读 ==========
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function get(k, d) { try { var v = localStorage.getItem("dbs:" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
  function set(k, v) { try { localStorage.setItem("dbs:" + k, JSON.stringify(v)); } catch (e) {} }

  // ---------- 阅读设置 ----------
  var SIZES = [0.9, 0.95, 1, 1.08, 1.16];
  var sheet = document.querySelector(".settings"), btn = document.querySelector(".set-btn");
  function applyTheme(t) {
    if (t === "light" || t === "dark") root.setAttribute("data-theme", t); else root.removeAttribute("data-theme");
    var dark = t === "dark" || (t !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
    [].forEach.call(document.querySelectorAll('meta[name="theme-color"]'), function (m) {
      if (t === "auto") m.setAttribute("content", m.media.indexOf("dark") > -1 ? "#131313" : "#f4f1ea");
      else m.setAttribute("content", dark ? "#131313" : "#f4f1ea");
    });
  }
  function applySize(i) { root.style.setProperty("--fs", SIZES[i]); }
  var theme = get("theme", "auto"), size = get("fs", 2);
  applyTheme(theme);

  if (sheet && btn) {
    var seg = sheet.querySelector(".seg"), dots = [].slice.call(sheet.querySelectorAll(".set-dots i"));
    function paint() {
      [].forEach.call(seg.querySelectorAll("button"), function (b, i) {
        var on = b.dataset.theme === theme;
        b.setAttribute("aria-checked", on ? "true" : "false");
        if (on) seg.style.setProperty("--i", i);
      });
      dots.forEach(function (d, i) { d.classList.toggle("on", i === size); });
      sheet.querySelector('[data-fs="-"]').disabled = size === 0;
      sheet.querySelector('[data-fs="+"]').disabled = size === SIZES.length - 1;
    }
    function open() {
      document.body.classList.add("set-open"); btn.setAttribute("aria-expanded", "true");
    }
    function close() {
      document.body.classList.remove("set-open"); btn.setAttribute("aria-expanded", "false");
    }
    btn.addEventListener("click", function () { document.body.classList.contains("set-open") ? close() : open(); });
    [].forEach.call(document.querySelectorAll("[data-set-close]"), function (el) { el.addEventListener("click", close); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    [].forEach.call(seg.querySelectorAll("button"), function (b) {
      b.addEventListener("click", function () { theme = b.dataset.theme; set("theme", theme); applyTheme(theme); paint(); });
    });
    [].forEach.call(sheet.querySelectorAll("[data-fs]"), function (b) {
      b.addEventListener("click", function () {
        var y = window.scrollY / Math.max(1, root.scrollHeight - innerHeight); // 保持阅读位置
        size = Math.max(0, Math.min(SIZES.length - 1, size + (b.dataset.fs === "+" ? 1 : -1)));
        set("fs", size); applySize(size); paint();
        window.scrollTo(0, y * (root.scrollHeight - innerHeight));
      });
    });
    // 默认朗读速度:存一次,所有文章都按它读;正在朗读时立即生效
    var LR = (function () { for (var a = [], i = 5; i <= 50; i++) a.push(i / 10); return a; })(), lrVal = sheet.querySelector(".set-rate-val");
    // 朗读速度 0.5～5 倍,每按一下加减 0.1;按住不放连续调整
    function lrGet() { try { var r = Math.round(parseFloat(localStorage.getItem("dbs:listen-rate")) * 10) / 10; if (LR.indexOf(r) > -1) return LR.indexOf(r); } catch (e) {} return LR.indexOf(1); }
    var lrRange = sheet.querySelector(".set-rate-range");
    function lrPaint() {
      var i = lrGet();
      if (lrVal) lrVal.textContent = LR[i].toFixed(1) + "×";
      if (lrRange) { lrRange.value = LR[i]; lrRange.style.setProperty("--p", (i / (LR.length - 1) * 100) + "%"); }
      var minus = sheet.querySelector('[data-lr="-"]'), plus = sheet.querySelector('[data-lr="+"]');
      if (minus) minus.disabled = i === 0;
      if (plus) plus.disabled = i === LR.length - 1;
    }
    [].forEach.call(sheet.querySelectorAll("[data-lr]"), function (b) {
      var holdT = null, repT = null, held = false;
      function step() {
        var i = Math.max(0, Math.min(LR.length - 1, lrGet() + (b.dataset.lr === "+" ? 1 : -1)));
        try { localStorage.setItem("dbs:listen-rate", String(LR[i])); } catch (e) {}
        lrPaint();
      }
      function done() {
        clearTimeout(holdT); clearInterval(repT);
        if (held) document.dispatchEvent(new CustomEvent("dbs:listen-rate"));
      }
      b.addEventListener("pointerdown", function () {
        held = false;
        holdT = setTimeout(function () { held = true; repT = setInterval(step, 90); }, 450);
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) { b.addEventListener(ev, done); });
      b.addEventListener("click", function () {
        if (held) { held = false; return; } // 长按已经调过了
        step();
        document.dispatchEvent(new CustomEvent("dbs:listen-rate"));
      });
    });
    // 滑动条:拖动时只更新数字,松手后才让正在朗读的声音换速度
    if (lrRange) {
      lrRange.addEventListener("input", function () {
        try { localStorage.setItem("dbs:listen-rate", String(Math.round(parseFloat(lrRange.value) * 10) / 10)); } catch (e) {}
        lrPaint();
      });
      lrRange.addEventListener("change", function () { document.dispatchEvent(new CustomEvent("dbs:listen-rate")); });
    }
    btn.addEventListener("click", lrPaint);
    lrPaint();
    window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", function () { applyTheme(theme); });
    paint();
  }

  // ---------- 首页 / 往期:显示阅读进度 ----------
  [].forEach.call(document.querySelectorAll("[data-progress]"), function (el) {
    var p = get("pos:" + el.dataset.progress, null);
    if (!p || p.r < 0.02) return;
    el.textContent = p.done ? "已读完" : "已读 " + Math.round(p.r * 100) + "%";
    el.classList.add("has");
  });

  // ---------- 文章页:记录位置 + 续读提示 ----------
  var prose = document.querySelector(".post .prose");
  if (!prose) return;
  var key = "pos:" + location.pathname;
  var heads = [].slice.call(prose.querySelectorAll("h2[id], h3[id]"));
  function labelOf(h) { return h.getAttribute("data-toc") || h.textContent; }
  function current() {
    var h = null;
    for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top <= 120) h = heads[i]; else break; }
    return h;
  }
  var saved = get(key, null), t = null;
  window.addEventListener("scroll", function () {
    if (t) return;
    t = setTimeout(function () {
      t = null;
      var max = root.scrollHeight - innerHeight, r = max > 0 ? scrollY / max : 0, h = current();
      var prev = get(key, null);
      set(key, { r: r, done: !!(prev && prev.done) || r >= 0.97, id: h ? h.id : "", label: h ? labelOf(h) : "导读", at: Date.now() });
    }, 400);
  }, { passive: true });

  if (location.hash || !saved || saved.r < 0.04 || saved.r >= 0.97) return;
  var toast = document.createElement("div");
  toast.className = "resume";
  toast.setAttribute("role", "status");
  toast.innerHTML = '<button type="button" class="resume-go"><small>继续阅读</small><b></b></button><button type="button" class="resume-x" aria-label="不用了">×</button>';
  toast.querySelector("b").textContent = saved.label + " · " + Math.round(saved.r * 100) + "%";
  document.body.appendChild(toast);
  requestAnimationFrame(function () { requestAnimationFrame(function () { toast.classList.add("show"); }); });
  function hide() { toast.classList.remove("show"); setTimeout(function () { toast.remove(); }, 600); window.removeEventListener("scroll", onScroll); }
  function onScroll() { if (scrollY > 300) hide(); }
  window.addEventListener("scroll", onScroll, { passive: true });
  setTimeout(hide, 9000);
  toast.querySelector(".resume-x").addEventListener("click", hide);
  toast.querySelector(".resume-go").addEventListener("click", function () {
    hide();
    var target = saved.r * (root.scrollHeight - innerHeight);
    if (!reduce && Math.abs(target - scrollY) > 1600) window.scrollTo(0, target - 500);
    window.scrollTo({ top: target, behavior: reduce ? "auto" : "smooth" });
  });
})();

// ========== 离线阅读:注册 service worker ==========
(function () {
  if (!("serviceWorker" in navigator)) return;
  if (location.protocol !== "https:" && location.hostname !== "localhost") return;
  var link = document.querySelector('link[rel="manifest"]');
  var base = link ? link.getAttribute("href").replace("/manifest.webmanifest", "") : "";
  window.addEventListener("load", function () { navigator.serviceWorker.register(base + "/sw.js").catch(function () {}); });
})();

// ========== 分享 / 金句卡片 / 听书 ==========
(function () {
  var root = document.documentElement;
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- 轻提示 ----------
  var toastEl = null, toastT = null;
  function toast(msg, ms) {
    if (!toastEl) { toastEl = document.createElement("div"); toastEl.className = "toast"; toastEl.setAttribute("role", "status"); document.body.appendChild(toastEl); }
    toastEl.textContent = msg;
    toastEl.classList.add("show");
    clearTimeout(toastT);
    toastT = setTimeout(function () { toastEl.classList.remove("show"); }, ms || 1800);
  }
  function copy(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text);
    var t = document.createElement("textarea"); t.value = text; t.style.position = "fixed"; t.style.opacity = "0";
    document.body.appendChild(t); t.select();
    try { document.execCommand("copy"); } catch (e) {}
    t.remove();
    return Promise.resolve();
  }

  // ---------- 分享文章 ----------
  var shareBtn = document.querySelector(".act-share");
  if (shareBtn) shareBtn.addEventListener("click", function () {
    var data = { title: document.title, text: (document.querySelector('meta[name="description"]') || {}).content || "", url: location.href.split("#")[0] };
    if (navigator.share) navigator.share(data).catch(function () {});
    else copy(data.url).then(function () { toast("链接已复制"); });
  });

  // ---------- 金句卡片 ----------
  var SEG = window.Intl && Intl.Segmenter ? new Intl.Segmenter("zh", { granularity: "word" }) : null;
  function words(text) { return SEG ? Array.from(SEG.segment(text), function (s) { return s.segment; }) : text.split(""); }
  function wrap(ctx, text, maxW) {
    var lines = [], line = "";
    words(text).forEach(function (w) {
      if (ctx.measureText(line + w).width > maxW && line) { lines.push(line); line = w.replace(/^\s+/, ""); }
      else line += w;
    });
    if (line) lines.push(line);
    // 标点不放行首
    for (var i = 1; i < lines.length; i++) {
      while (/^[，。、；：！？”’）》,.;:!?)]/.test(lines[i])) { lines[i - 1] += lines[i][0]; lines[i] = lines[i].slice(1); }
    }
    return lines.filter(Boolean);
  }
  function cssVar(n, d) { return getComputedStyle(root).getPropertyValue(n).trim() || d; }
  function drawCard(quote, book, author) {
    var W = 1080, H = 1350, c = document.createElement("canvas");
    c.width = W; c.height = H;
    var x = c.getContext("2d");
    var serif = '"Noto Serif SC", "Songti SC", serif', display = '"Playfair Display", serif';
    x.fillStyle = "#ffffff"; x.fillRect(0, 0, W, H);
    x.strokeStyle = "#e3e3e0"; x.lineWidth = 2; x.strokeRect(54, 54, W - 108, H - 108);
    x.strokeRect(66, 66, W - 132, H - 132);
    // 书签
    x.fillStyle = "#161616";
    x.beginPath(); x.moveTo(W - 230, 0); x.lineTo(W - 160, 0); x.lineTo(W - 160, 230); x.lineTo(W - 195, 200); x.lineTo(W - 230, 230); x.closePath(); x.fill();
    // 金句
    x.fillStyle = "#1d1d1d";
    var size = quote.length > 60 ? 50 : quote.length > 36 ? 58 : 66;
    x.font = "400 " + size + "px " + serif;
    var lines = wrap(x, quote, W - 300), lh = size * 1.75;
    var y0 = Math.max(400, Math.round((H - (lines.length * lh + 110)) / 2)); // 金句在卡片里垂直居中
    x.fillStyle = cssVar("--gold", "#b8975a"); x.font = "italic 400 160px " + display;
    x.fillText("“", 140, y0 - 90); // 引号
    x.fillStyle = "#1d1d1d"; x.font = "400 " + size + "px " + serif;
    lines.forEach(function (l, i) { x.fillText(l, 150, y0 + i * lh); });
    var y = y0 + lines.length * lh + 30;
    x.fillStyle = cssVar("--gold", "#b8975a"); x.fillRect(150, y, 56, 3);
    x.fillStyle = "#4b4b4b"; x.font = "400 34px " + serif;
    x.fillText("— " + book + (author ? "  " + author : ""), 150, y + 72);
    // 刊名
    x.fillStyle = "#1d1d1d"; x.font = "700 34px " + serif;
    x.fillText("日 知 录", 150, H - 150);
    x.fillStyle = "#8b8b8b"; x.font = "italic 400 28px " + display;
    x.fillText("Daily Notes", 150, H - 104);
    x.font = "400 24px -apple-system, sans-serif"; x.textAlign = "right";
    x.fillText(location.host, W - 150, H - 104);
    return c;
  }
  function openCard(quote, by) {
    var book = by || ((document.querySelector(".post .tp-title") || {}).textContent || "");
    var author = by ? "" : ((document.querySelector(".post .tp-author") || {}).textContent || "");
    var fonts = document.fonts ? Promise.all([
      document.fonts.load('400 60px "Noto Serif SC"', quote + book + author),
      document.fonts.load('700 34px "Noto Serif SC"', "日知录"),
      document.fonts.load('italic 400 28px "Playfair Display"', "Daily Notes“")
    ]) : Promise.resolve();
    fonts.catch(function () {}).then(function () {
      var src = by ? by : book.trim() ? "《" + book.trim() + "》" : (document.querySelector(".post h1") || {}).textContent || "日知录";
      var canvas = drawCard(quote, src, author.trim());
      canvas.toBlob(function (blob) {
        var urlObj = URL.createObjectURL(blob);
        var sheet = document.createElement("div");
        sheet.className = "card-sheet";
        sheet.innerHTML = '<div class="card-backdrop"></div><div class="card-panel" role="dialog" aria-label="金句卡片"><img alt="金句卡片"><p class="card-tip">长按图片也可以保存</p><div class="card-acts"><button type="button" class="card-share">分享</button><a class="card-save" download="日知录-金句.png">保存图片</a><button type="button" class="card-close">完成</button></div></div>';
        sheet.querySelector("img").src = urlObj;
        sheet.querySelector(".card-save").href = urlObj;
        document.body.appendChild(sheet);
        requestAnimationFrame(function () { requestAnimationFrame(function () { sheet.classList.add("show"); }); });
        function close() { sheet.classList.remove("show"); setTimeout(function () { sheet.remove(); URL.revokeObjectURL(urlObj); }, 500); }
        sheet.querySelector(".card-backdrop").addEventListener("click", close);
        sheet.querySelector(".card-close").addEventListener("click", close);
        var file = new File([blob], "日知录-金句.png", { type: "image/png" });
        var shareBtn2 = sheet.querySelector(".card-share");
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          shareBtn2.addEventListener("click", function () { navigator.share({ files: [file], title: "日知录" }).catch(function () {}); });
        } else shareBtn2.remove();
      }, "image/png");
    });
  }
  [].forEach.call(document.querySelectorAll(".prose blockquote.pull, .quote blockquote, .fp-quote blockquote"), function (q) {
    var p = q.querySelector("p") || q;
    var text = p.textContent.trim();
    var b = document.createElement("button");
    b.type = "button"; b.className = "qc-btn"; b.textContent = "生成金句卡片";
    var cap = q.parentNode.querySelector("figcaption");
    b.addEventListener("click", function () { openCard(text, cap && q.closest(".fp-quote") ? cap.textContent.trim() : null); });
    q.insertAdjacentElement("afterend", b);
  });

  // ---------- 听书 ----------
  var listen = document.querySelector(".act-listen"), prose = document.querySelector(".post .prose");
  var edBtn = document.querySelector(".listen-edition");
  var synth = window.speechSynthesis;
  var barListen = document.querySelector(".bar-listen");
  if ((!(listen && prose) && !edBtn) || !synth || !window.SpeechSynthesisUtterance) { if (listen) listen.remove(); if (barListen) barListen.remove(); if (edBtn) edBtn.remove(); return; }
  // 闭眼听:跳过只适合看的部分(要点框、步骤演示等图示、翻卡、操作提示)
  function collect(root) {
    return [].slice.call(root.querySelectorAll("h2, h3, h4, p, li, dd, .law b"))
      .filter(function (el) {
        if (el.closest(".compound, .tracker, .clipjar, .formula.fill, figure, .ch-head .ch-en, .loop, .laws, .flips, .qc-btn, .keys, .hint, .brief")) return false;
        if (el.matches("li") && el.querySelector("p")) return false;
        return el.textContent.trim().length > 1;
      });
  }
  function mk(text) { var p = document.createElement("p"); p.textContent = text; return p; }
  // 开头先读栏目、标题和副标题
  function intro(doc, prefix) {
    var h = doc.querySelector(".post-head h1"), sub = doc.querySelector(".post-head .subtitle"), tag = doc.querySelector(".post-head .tag");
    var sec = tag ? [].map.call(tag.childNodes, function (n) { return n.classList && n.classList.contains("num") ? "" : n.textContent; }).join("") : "";
    var t = (prefix || "") + (sec ? sec.trim() + "。" : "") + (h ? h.textContent.trim() + "。" : "") + (sub ? sub.textContent.trim() + "。" : "");
    return mk(t);
  }
  var blocks = prose ? [intro(document)].concat(collect(prose)) : [];
  var curDoc = document, curUrl = location.href, external = false, queued = null, ending = false;
  var voice = null;
  function pickVoice() {
    var vs = synth.getVoices().filter(function (v) { return /^zh(-|_)?(CN|Hans)?/i.test(v.lang); });
    var prefer = ["Tingting", "Xiaoxiao", "Yunxi", "普通话", "Mandarin", "Chinese"];
    voice = vs.sort(function (a, b) {
      function score(v) { for (var i = 0; i < prefer.length; i++) if (v.name.indexOf(prefer[i]) > -1) return i; return 99; }
      return score(a) - score(b);
    })[0] || null;
  }
  pickVoice();
  if (synth.addEventListener) synth.addEventListener("voiceschanged", pickVoice);

  // 网页朗读不受系统“语速”设置影响,只认这里的 rate;苹果设备上同样的数值听起来更慢,所以档位放宽到 3×。
  // 默认速度在“Aa 阅读设置”里设一次即可;播放中改速度、暂停再继续,都从刚才读到的那个词接着读,不重读整段。
  var RATES = (function () { for (var a = [], i = 5; i <= 50; i++) a.push(i / 10); return a; })(), idx = -1, pos = 0, playing = false, bar = null, fails = 0, cur = null;
  function savedRate() {
    try { var r = Math.round(parseFloat(localStorage.getItem("dbs:listen-rate")) * 10) / 10; if (RATES.indexOf(r) > -1) return RATES.indexOf(r); } catch (e) {}
    return RATES.indexOf(1);
  }
  var rate = savedRate();
  var uT0 = 0, uFrom = 0;
  function setRate(i, persist) {
    rate = i;
    lpPaint();
    if (persist) { try { localStorage.setItem("dbs:listen-rate", String(RATES[rate])); } catch (e) {} }
    if (bar) bar.querySelector(".pl-rate").textContent = RATES[rate].toFixed(1) + "×";
    if (playing) restartHere(); // 从当前词接着读
  }
  document.addEventListener("dbs:listen-rate", function () { var r = savedRate(); if (r !== rate) setRate(r, false); });
  // 朗读用的文字:去掉括号里的英文原名、期刊名,斜杠读作“或”
  function textOf(i) {
    return blocks[i].textContent.replace(/\s+/g, " ")
      .replace(/\s*（[\x00-\x7F·‘’“”—–…]*[A-Za-z][\x00-\x7F·‘’“”—–…]*）/g, "")
      .replace(/\s*\([\x00-\x7F]*[A-Za-z][\x00-\x7F]*\)/g, "")
      .replace(/([\u4e00-\u9fff])\/([\u4e00-\u9fff])/g, "$1或$2")
      .trim();
  }
  function label(i) {
    for (var j = i; j >= 0; j--) if (/^H[234]$/.test(blocks[j].tagName)) return blocks[j].getAttribute("data-toc") || blocks[j].textContent;
    return external ? "开场" : "导读";
  }
  function ui() {
    if (!bar) {
      bar = document.createElement("div");
      bar.className = "player";
      bar.innerHTML = '<button type="button" class="pl-toggle" aria-label="暂停"></button><div class="pl-info"><small>正在朗读 · 轻点段落可跳读</small><b></b></div><button type="button" class="pl-rate" aria-label="朗读速度">' + RATES[rate].toFixed(1) + '×</button><button type="button" class="pl-close" aria-label="停止朗读">×</button><i class="pl-bar"></i>';
      document.body.appendChild(bar);
      bar.querySelector(".pl-toggle").addEventListener("click", function () { playing ? pause() : resume(); });
      bar.querySelector(".pl-rate").addEventListener("click", function () { var sb = document.querySelector(".set-btn"); if (sb) sb.click(); });
      bar.querySelector(".pl-close").addEventListener("click", stop);
      requestAnimationFrame(function () { requestAnimationFrame(function () { bar.classList.add("show"); }); });
      document.body.classList.add("listening");
    }
    bar.classList.toggle("paused", !playing);
    bar.querySelector(".pl-toggle").setAttribute("aria-label", playing ? "暂停" : "继续");
    bar.querySelector(".pl-info b").textContent = label(Math.max(idx, 0));
    var h1 = curDoc.querySelector(".post-head h1");
    bar.querySelector(".pl-info small").textContent = external ? "正在朗读 · " + (h1 ? h1.textContent : "今日一期") : "正在朗读 · 轻点段落可跳读";
    bar.style.setProperty("--p", Math.max(0, idx + 1) / blocks.length);
    lpPaint();
  }
  function mark(i, scroll) {
    blocks.forEach(function (b) { b.classList.remove("reading"); });
    if (!blocks[i]) return;
    blocks[i].classList.add("reading");
    if (!scroll || !blocks[i].isConnected) return;
    var r = blocks[i].getBoundingClientRect();
    if (r.top < 90 || r.bottom > innerHeight - 120) window.scrollTo({ top: r.top + scrollY - innerHeight * 0.3, behavior: reduce ? "auto" : "smooth" });
  }
  // 从第 i 段的第 from 个字开始读
  function speak(i, from) {
    if (i >= blocks.length) { finish(); return; }
    var changed = i !== idx;
    idx = i; pos = from || 0; mark(i, changed || !from); ui();
    var full = textOf(i), start = pos;
    var u = new SpeechSynthesisUtterance(full.slice(start));
    cur = u; uT0 = performance.now(); uFrom = start;
    u.lang = "zh-CN"; if (voice) u.voice = voice; u.rate = RATES[rate];
    u.onboundary = function (e) { if (cur === u && typeof e.charIndex === "number") pos = start + e.charIndex; };
    u.onend = function () { if (cur !== u) return; fails = 0; if (playing) speak(i + 1, 0); };
    u.onerror = function (e) {
      if (cur !== u || e.error === "interrupted" || e.error === "canceled" || !playing) return;
      if (++fails >= 2) { stop(); toast("这台设备暂时无法朗读"); return; } // 没有可用语音时不要一路跳到结尾
      speak(i + 1, 0);
    };
    synth.speak(u);
  }
  function hush() { cur = null; synth.cancel(); }
  // 一篇读完:接着读本期下一篇(在这一页里取来接着读,不跳页,所以不用睁眼点);到深度阅读前停下
  function finish() {
    if (ending) { stop(); return; }
    if (queued) { var q = queued; queued = null; return continueTo(q, ""); }
    var a = curDoc.querySelector(".next-read .next-card"), small = a && a.querySelector("small");
    if (a && !/深度阅读|读书/.test(small ? small.textContent : "")) return continueTo(new URL(a.getAttribute("href"), curUrl).href, "下一篇。");
    ending = true;
    var book = a ? a.querySelector("span") : null;
    blocks.push(mk(book ? "今天的文章听完了。这一期还有一本书，《" + book.textContent + "》，想听的话，打开它再点朗读。" : "这一期听完了。"));
    speak(blocks.length - 1, 0);
  }
  function continueTo(href, prefix) {
    ui();
    fetch(href).then(function (r) { return r.text(); }).then(function (html) {
      if (!playing) return;
      var doc = new DOMParser().parseFromString(html, "text/html"), pr = doc.querySelector(".post .prose");
      if (!pr) { stop(); toast("下一篇加载失败"); return; }
      curDoc = doc; curUrl = href; external = href.split("#")[0] !== location.href.split("#")[0];
      blocks = [intro(doc, prefix)].concat(collect(pr));
      idx = -1; speak(0, 0);
    }).catch(function () { stop(); toast("下一篇加载失败，请检查网络"); });
  }
  // 朗读时保持屏幕常亮:多数手机熄屏后网页朗读会停,闭眼听时屏幕亮着即可
  var lock = null;
  function wake(on) {
    try {
      if (on && !lock && navigator.wakeLock) navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); }).catch(function () {});
      if (!on && lock) { lock.release(); lock = null; }
    } catch (e) {}
  }
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "visible" && playing) wake(true); });
  function restartHere() { hush(); speak(idx, pos); }
  function firstVisible() {
    if (external) return 0;
    for (var i = 1; i < blocks.length; i++) if (blocks[i].getBoundingClientRect().bottom > 100) return i === 1 ? 0 : i; // 还没读过开头就从标题读起
    return 0;
  }
  function play(from) { playing = true; ending = false; wake(true); hush(); speak(from >= 0 ? from : firstVisible(), 0); }
  function resume() { playing = true; wake(true); hush(); speak(Math.max(idx, 0), pos); }
  function pause() { playing = false; wake(false); hush(); ui(); }
  function stop() {
    playing = false; wake(false); hush(); idx = -1; pos = 0; ending = false; queued = null;
    if (external || !prose) { curDoc = document; curUrl = location.href; external = false; blocks = prose ? [intro(document)].concat(collect(prose)) : []; }
    blocks.forEach(function (b) { b.classList.remove("reading"); });
    if (bar) { bar.classList.remove("show"); var old = bar; bar = null; setTimeout(function () { old.remove(); }, 500); }
    document.body.classList.remove("listening");
    lpPaint();
  }
  // ---------- 文章里的播放器:后退/前进 15 秒、进度条、已听/剩余时间 ----------
  // 网页朗读没有真实的时间轴,按“每秒约 4.5 个字 × 语速”估算,拖动和快进都换算成字数
  var lp = document.querySelector(".lp"), CPS = 4.5, offs = [0], offsFor = null, lpTimer = null, seeking = false;
  if (lp) document.body.classList.add("has-lp");
  function recalc() {
    if (offsFor === blocks && offs.length === blocks.length + 1) return;
    offs = [0]; for (var i = 0; i < blocks.length; i++) offs.push(offs[i] + textOf(i).length);
    offsFor = blocks;
  }
  function charNow() {
    recalc();
    if (idx < 0) return 0;
    var c = pos;
    if (playing) c = Math.max(pos, uFrom + (performance.now() - uT0) / 1000 * CPS * RATES[rate]);
    return Math.min(offs[idx] + c, offs[idx + 1] || offs[offs.length - 1]);
  }
  function fmt(sec) { sec = Math.max(0, Math.round(sec)); return Math.floor(sec / 60) + ":" + ("0" + sec % 60).slice(-2); }
  function lpPaint(previewChar) {
    if (!lp) return;
    var on = !!bar;
    lp.classList.toggle("on", on);
    lp.classList.toggle("paused", !playing);
    lp.querySelector(".lp-toggle").setAttribute("aria-label", playing ? "暂停" : "继续");
    lp.querySelector(".lp-rate").textContent = RATES[rate].toFixed(1) + "×";
    if (!on) { clearInterval(lpTimer); lpTimer = null; return; }
    recalc();
    var total = offs[offs.length - 1] || 1, c = previewChar != null ? previewChar : charNow(), sp = CPS * RATES[rate];
    if (!seeking) lp.querySelector(".lp-seek").value = Math.round(c / total * 1000);
    lp.querySelector(".lp-seek").style.setProperty("--p", (c / total * 100) + "%");
    lp.querySelector(".lp-el").textContent = fmt(c / sp);
    lp.querySelector(".lp-re").textContent = "-" + fmt((total - c) / sp);
    if (!lpTimer) lpTimer = setInterval(function () { if (playing) lpPaint(); }, 500);
  }
  function seekTo(c) {
    recalc();
    var total = offs[offs.length - 1];
    c = Math.max(0, Math.min(total - 1, Math.round(c)));
    var i = 0; while (i < blocks.length - 1 && offs[i + 1] <= c) i++;
    var from = c - offs[i];
    if (playing) { hush(); speak(i, from); }
    else { idx = i; pos = from; mark(i, true); ui(); }
  }
  if (lp) {
    lp.querySelector(".lp-toggle").addEventListener("click", function () { playing ? pause() : resume(); });
    lp.querySelector(".lp-back").addEventListener("click", function () { seekTo(charNow() - 15 * CPS * RATES[rate]); });
    lp.querySelector(".lp-fwd").addEventListener("click", function () { seekTo(charNow() + 15 * CPS * RATES[rate]); });
    lp.querySelector(".lp-rate").addEventListener("click", function () { var sb = document.querySelector(".set-btn"); if (sb) sb.click(); });
    var seek = lp.querySelector(".lp-seek");
    seek.addEventListener("input", function () { seeking = true; recalc(); lpPaint(seek.value / 1000 * offs[offs.length - 1]); });
    seek.addEventListener("change", function () { seeking = false; recalc(); seekTo(seek.value / 1000 * offs[offs.length - 1]); });
  }
  function onScreen(i) { var r = blocks[i] && blocks[i].getBoundingClientRect(); return !!r && r.bottom > 60 && r.top < innerHeight - 60; }
  // 暂停后如果已经滑到别处,就从眼前这段开始读;还在原处就接着刚才的词读
  function toggleListen() {
    if (!bar) return play(-1); if (playing) return pause(); if (external) return resume(); onScreen(idx) ? resume() : play(-1); }
  if (listen) listen.addEventListener("click", toggleListen);
  // 首页“听今天这一期”:先读一句开场(iOS 要求第一句必须在点按时发出),同时去取头条,接着整期连读
  if (edBtn) edBtn.addEventListener("click", function () {
    if (bar && playing) { pause(); return; }
    if (bar && external) { resume(); return; }
    external = true; queued = new URL(edBtn.getAttribute("data-start"), location.href).href;
    blocks = [mk(edBtn.getAttribute("data-intro"))];
    play(0);
  });
  // 顶栏的耳机按钮:滑到哪里都能点,从屏幕上第一段开始读
  if (barListen) barListen.addEventListener("click", toggleListen);
  // 朗读中轻点任意段落,从那一段开始读
  if (prose) prose.addEventListener("click", function (e) {
    if (!bar || external || e.target.closest("a, button, input, textarea, select, label, summary, figure, .drill, .formula, .tracker")) return;
    var sel = window.getSelection && String(window.getSelection());
    if (sel) return;
    for (var i = 0; i < blocks.length; i++) {
      if (blocks[i] === e.target || blocks[i].contains(e.target)) { play(i); return; }
    }
  });
  window.addEventListener("pagehide", function () { synth.cancel(); });
})();

// ========== 72 法则计算器 ==========
(function () {
  [].forEach.call(document.querySelectorAll(".rule72"), function (box) {
    var r = box.querySelector(".r72-r"), yrs = box.querySelector(".r72-years"), real = box.querySelector(".r72-real"), out = box.querySelector(".r72-rate");
    var last = null;
    function draw() {
      var v = parseFloat(r.value), est = 72 / v, exact = Math.log(2) / Math.log(1 + v / 100);
      yrs.textContent = est % 1 === 0 ? String(est) : est.toFixed(1);
      real.textContent = exact.toFixed(1);
      out.textContent = v + "%";
      r.style.setProperty("--p", ((v - r.min) / (r.max - r.min)) * 100 + "%");
      if (last !== null && last !== v && navigator.vibrate) { try { navigator.vibrate(4); } catch (e) {} }
      last = v;
    }
    r.addEventListener("input", draw);
    draw();
  });
})();

// ========== 演示动画组件 ==========
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var $$ = function (sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); };
  function haptic(ms) { try { if (navigator.vibrate) navigator.vibrate(ms || 6); } catch (e) {} }
  function onView(el, fn) {
    if (!("IntersectionObserver" in window)) { fn(); return; }
    var io = new IntersectionObserver(function (es) { if (es[0].isIntersecting) { io.disconnect(); fn(); } }, { rootMargin: "0px 0px -15% 0px" });
    io.observe(el);
  }
  function countTo(el, from, to, unit) {
    if (reduce) { el.textContent = to + unit; return; }
    var t0 = null;
    (function step(t) {
      if (!t0) t0 = t;
      var k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(from + (to - from) * e) + unit;
      if (k < 1) requestAnimationFrame(step);
    })(performance.now());
  }

  // 1. 可切换数据的条形图:<figure class="bars switch"> + .seg-tabs + .brow[data-vals]
  $$(".bars.switch").forEach(function (fig) {
    var tabs = $$(".seg-tabs button", fig), rows = $$(".brow[data-vals]", fig), cap = fig.querySelector("figcaption");
    var caps = cap && cap.dataset.caps ? cap.dataset.caps.split("|") : null, cur = 0;
    var unit = fig.dataset.unit == null ? "%" : fig.dataset.unit;
    var max = parseFloat(fig.dataset.max) || 100;
    function show(i) {
      tabs.forEach(function (t, k) { t.classList.toggle("on", k === i); t.setAttribute("aria-selected", k === i ? "true" : "false"); });
      rows.forEach(function (r) {
        var vals = r.dataset.vals.split(",").map(parseFloat), v = vals[i], old = vals[cur];
        r.style.setProperty("--v", (v / max) * 100);
        countTo(r.querySelector(".v"), i === cur ? v : old, v, unit);
      });
      if (caps) { cap.classList.remove("swap"); void cap.offsetWidth; cap.textContent = caps[i]; cap.classList.add("swap"); }
      cur = i;
    }
    tabs.forEach(function (t, i) { t.addEventListener("click", function () { if (i !== cur) { haptic(); show(i); } }); });
    show(0);
  });

  // 2. 步骤动画:<figure class="stepper"> ol > li,进入屏幕自动播放
  $$(".stepper").forEach(function (fig) {
    var steps = $$("ol > li", fig), bar = fig.querySelector(".st-track i"), btn = fig.querySelector(".st-play"), timer = null;
    function at(i) {
      steps.forEach(function (s, k) { s.classList.toggle("on", k <= i); s.classList.toggle("now", k === i); });
      if (bar) bar.style.setProperty("--p", steps.length > 1 ? Math.max(0, i) / (steps.length - 1) : 1);
    }
    function play() {
      clearInterval(timer);
      if (reduce) { at(steps.length - 1); return; }
      var i = 0; at(0);
      timer = setInterval(function () {
        i++;
        if (i >= steps.length) { clearInterval(timer); return; }
        at(i);
      }, 1500);
    }
    at(-1);
    if (btn) btn.addEventListener("click", play);
    onView(fig, play);
  });

  // 3. 记忆小实验:<figure class="memtest" data-words="a,b,c" data-seconds="8">
  $$(".memtest").forEach(function (fig) {
    var words = fig.dataset.words.split(/[,，]/).map(function (w) { return w.trim(); }).filter(Boolean);
    var secs = parseInt(fig.dataset.seconds || "8", 10), stage = fig.querySelector(".mt-stage"), timer = null;
    function intro() {
      stage.innerHTML = '<p class="mt-text">用 ' + secs + ' 秒记住接下来的 ' + words.length + ' 个词。时间一到，它们会消失。</p><button type="button" class="mt-btn">开始</button>';
      stage.querySelector(".mt-btn").addEventListener("click", showWords);
    }
    function showWords() {
      haptic();
      stage.innerHTML = '<div class="mt-words">' + words.map(function (w) { return "<span>" + w + "</span>"; }).join("") + '</div><div class="mt-clock"><i style="animation-duration:' + secs + 's"></i><b>' + secs + '</b></div>';
      var left = secs, b = stage.querySelector(".mt-clock b");
      clearInterval(timer);
      timer = setInterval(function () {
        left--; b.textContent = left;
        if (left <= 0) { clearInterval(timer); recall(); }
      }, 1000);
    }
    function recall() {
      haptic(10);
      stage.innerHTML = '<p class="mt-text">词已经消失了。现在凭记忆，把你记得的写下来（用空格或逗号隔开）：</p><textarea class="mt-input" rows="2" placeholder="例如：冰箱 钢琴 ……"></textarea><button type="button" class="mt-btn">对照答案</button>';
      var ta = stage.querySelector(".mt-input");
      ta.focus({ preventScroll: true });
      stage.querySelector(".mt-btn").addEventListener("click", function () { check(ta.value); });
    }
    function check(text) {
      var got = 0;
      var html = words.map(function (w) { var ok = text.indexOf(w) > -1; if (ok) got++; return '<span class="' + (ok ? "ok" : "miss") + '">' + w + "</span>"; }).join("");
      stage.innerHTML = '<div class="mt-score"><b>' + got + " / " + words.length + '</b><span>你回想出的词</span></div><div class="mt-words result">' + html + '</div><p class="mt-text">刚才这一下“费劲地回想”，就是一次提取练习。明天再试着想一次，你会发现还记得不少。</p><button type="button" class="mt-btn ghost">再来一次</button>';
      stage.querySelector(".mt-btn").addEventListener("click", intro);
      haptic(got === words.length ? [8, 60, 8] : 8);
    }
    intro();
  });

  // 4. 取舍选择器:<div class="tradeoff"> .to-opts > button
  $$(".tradeoff").forEach(function (box) {
    var opts = $$(".to-opts button", box), out = box.querySelector(".to-out");
    opts.forEach(function (o) {
      o.addEventListener("click", function () {
        haptic();
        opts.forEach(function (x) { x.classList.toggle("picked", x === o); x.classList.toggle("given", x !== o); });
        var lost = opts.filter(function (x) { return x !== o; }).map(function (x) { return "「" + x.textContent.trim() + "」"; });
        out.innerHTML = "你选择了「<b>" + o.textContent.trim() + "</b>」，同时也放弃了 " + lost.join("、") + "。<br>这个选择的机会成本，就是其中你最舍不得的那一个。";
        out.classList.remove("show"); void out.offsetWidth; out.classList.add("show");
      });
    });
  });

  // 5. 注意力残留模拟:<figure class="residue">
  $$(".residue").forEach(function (fig) {
    var val = fig.querySelector(".rs-val"), bar = fig.querySelector(".rs-bar"), log = fig.querySelector(".rs-log"), residue = 0;
    function render(msg) {
      var focus = Math.max(0, Math.round(100 - residue));
      countTo(val, parseInt(val.textContent, 10) || 100, focus, "%");
      bar.style.setProperty("--p", focus / 100);
      fig.classList.toggle("low", focus < 50);
      if (msg) { var li = document.createElement("li"); li.textContent = msg; log.insertBefore(li, log.firstChild); while (log.children.length > 3) log.lastChild.remove(); }
    }
    $$(".rs-btns button", fig).forEach(function (b) {
      b.addEventListener("click", function () {
        haptic();
        var act = b.dataset.act;
        if (act === "switch") { var add = Math.max(6, 22 - residue * 0.15); residue = Math.min(85, residue + add); render("切换了一次任务：上一件事还挂在心上，专注力下降。"); }
        else if (act === "plan") { residue = residue * 0.35; render("写下了“回来从哪继续”：大脑可以放下它了，专注力回升。"); }
        else { residue = 0; log.innerHTML = ""; render(); }
      });
    });
    render();
  });

  // 6. 72 法则的翻倍时间轴
  $$(".rule72").forEach(function (box) {
    var r = box.querySelector(".r72-r"), marks = box.querySelector(".r72-marks"), span = parseFloat(box.dataset.span || "36");
    if (!r || !marks) return;
    function draw() {
      var d = 72 / parseFloat(r.value), html = "", k = 1;
      while (d * k <= span + 0.001 && k <= 8) {
        var x = (d * k) / span * 100;
        html += '<span class="r72-mark" style="left:' + x + '%;transition-delay:' + (k * 40) + 'ms"><b>×' + Math.pow(2, k) + "</b><i>" + (Math.round(d * k * 10) / 10) + " 年</i></span>";
        k++;
      }
      marks.innerHTML = html || '<span class="r72-none">' + span + " 年内还翻不了一倍</span>";
    }
    r.addEventListener("input", draw);
    draw();
  });
})();

// 技能课组件:改前/改后对照、练一练
(function () {
  var $$ = function (sel, root) { return [].slice.call((root || document).querySelectorAll(sel)); };
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // 改前 / 改后:<figure class="ba"> + .seg-tabs + 两个 .ba-pane
  $$("figure.ba").forEach(function (fig) {
    var tabs = $$(".seg-tabs button", fig), panes = $$(".ba-pane", fig), cur = -1;
    function show(i) {
      if (i === cur) return;
      tabs.forEach(function (b, j) { b.classList.toggle("on", j === i); b.setAttribute("aria-selected", j === i); });
      panes.forEach(function (p, j) { p.hidden = j !== i; });
      if (cur >= 0 && !reduce && panes[i].animate) panes[i].animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
      cur = i;
    }
    tabs.forEach(function (b, i) { b.addEventListener("click", function () { show(i); }); });
    show(0);
  });

  // 练一练:<div class="drill" data-key> 写下答案(保存在本机),再看参考答案
  $$(".drill").forEach(function (box) {
    var inp = box.querySelector(".drill-in"), btn = box.querySelector(".drill-btn"), ans = box.querySelector(".drill-ans");
    var key = "dbs:drill:" + location.pathname + ":" + (box.dataset.key || "");
    if (inp) {
      try { inp.value = localStorage.getItem(key) || ""; } catch (e) {}
      inp.addEventListener("input", function () { try { localStorage.setItem(key, inp.value); } catch (e) {} });
    }
    if (!btn || !ans) return;
    btn.addEventListener("click", function () {
      var open = ans.hidden;
      ans.hidden = !open;
      btn.textContent = open ? "收起参考答案" : "看参考答案";
      box.classList.toggle("revealed", open);
      if (open && !reduce && ans.animate) ans.animate([{ opacity: 0, transform: "translateY(-4px)" }, { opacity: 1, transform: "none" }], { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
    });
  });
})();

// 左上角菜单:打开 / 关闭
(function () {
  var btn = document.querySelector(".menu-btn"), menu = document.getElementById("menu");
  if (!btn || !menu) return;
  var closeBtn = menu.querySelector(".menu-close");
  function open() {
    document.body.classList.add("menu-open"); btn.setAttribute("aria-expanded", "true");
    setTimeout(function () { closeBtn && closeBtn.focus({ preventScroll: true }); }, 60);
  }
  function close() {
    document.body.classList.remove("menu-open"); btn.setAttribute("aria-expanded", "false");
  }
  btn.addEventListener("click", open);
  if (closeBtn) closeBtn.addEventListener("click", close);
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && document.body.classList.contains("menu-open")) close(); });
  // 点当前页的链接只关菜单;从后退缓存回来时保证菜单是关着的
  menu.addEventListener("click", function (e) {
    var a = e.target.closest("a");
    if (a && a.href.split("#")[0] === location.href.split("#")[0]) { e.preventDefault(); close(); }
  });
  window.addEventListener("pageshow", close);
})();

// ========== 要点 Key Points:默认只露前三条 ==========
(function () {
  [].forEach.call(document.querySelectorAll(".keys"), function (box) {
    var items = box.querySelectorAll("li");
    if (items.length <= 3) return;
    box.classList.add("folded");
    var btn = document.createElement("button");
    btn.type = "button"; btn.className = "keys-more"; btn.textContent = "展开全部 " + items.length + " 条";
    btn.addEventListener("click", function () {
      var folded = box.classList.toggle("folded");
      btn.textContent = folded ? "展开全部 " + items.length + " 条" : "收起";
    });
    box.appendChild(btn);
  });
})();


// ========== 横向滑动的一排卡片:左右箭头 ==========
(function () {
  [].forEach.call(document.querySelectorAll(".rail"), function (r) {
    var t = r.querySelector(".rail-track"), prev = r.querySelector(".rail-prev"), next = r.querySelector(".rail-next");
    if (!t) return;
    function step() { var c = t.querySelector(".card"); return c ? c.getBoundingClientRect().width + 16 : t.clientWidth * 0.8; }
    function paint() { prev.disabled = t.scrollLeft < 4; next.disabled = t.scrollLeft + t.clientWidth > t.scrollWidth - 4; }
    prev.addEventListener("click", function () { t.scrollBy({ left: -step(), behavior: "smooth" }); });
    next.addEventListener("click", function () { t.scrollBy({ left: step(), behavior: "smooth" }); });
    t.addEventListener("scroll", paint, { passive: true });
    paint();
  });
})();
