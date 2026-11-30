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
