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

  // 3. 返回键:从本站点进来就退回上一页(保留原来的滚动位置),否则回首页
  var back = document.querySelector(".bar .back");
  if (back) back.addEventListener("click", function (e) {
    var ref = document.referrer;
    if (ref && new URL(ref).origin === location.origin && history.length > 1) { e.preventDefault(); history.back(); }
  });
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
  g.textContent = w + (g.dataset.book ? "，今日读" + g.dataset.book : "");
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
    ["dim", ".bar-side, .bar-title, .set-head button, .resume-x, .toc-close, .tr-reset, .more-link, .sections a, .foot-nav a, .kicker a, .brief-more"],
    ["scale", ".seg button, .set-size button, .resume-go, .read, .clip-btn, .flip, .tr-day, .toc-fab, .story-book, .press, .cta"]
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
      if (t === "auto") m.setAttribute("content", m.media.indexOf("dark") > -1 ? "#131313" : "#ffffff");
      else m.setAttribute("content", dark ? "#131313" : "#ffffff");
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
