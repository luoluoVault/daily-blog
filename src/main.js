// iOS 风格动效:滚动渐显、毛玻璃标题栏、大标题折叠、阅读进度
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var doc = document.documentElement;

  // 1. 滚动渐显(依次错开)
  var items = [].slice.call(document.querySelectorAll(".reveal"));
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting) {
          e.target.classList.add("in");
          io.unobserve(e.target);
        }
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.05 });
    items.forEach(function (el, i) {
      el.style.transitionDelay = Math.min(i % 6, 5) * 70 + "ms";
      io.observe(el);
    });
  } else {
    items.forEach(function (el) { el.classList.add("in"); });
  }

  // 2. 滚动联动:标题栏毛玻璃 / 大标题收起 / 阅读进度
  var bar = document.querySelector(".bar");
  var plate = document.querySelector(".nameplate");
  var prog = document.querySelector(".progress");
  var ticking = false;
  function update() {
    var y = window.scrollY || 0;
    bar.classList.toggle("solid", y > 8);
    if (plate) {
      var h = plate.getBoundingClientRect().height + 40;
      var t = Math.max(0, Math.min(1, y / h));
      document.body.classList.toggle("title-in-bar", t > 0.85);
      if (!reduce) {
        // 下拉橡皮筋放大,上滑缩小淡出
        var s = y < 0 ? 1 + Math.min(-y, 120) / 600 : 1 - t * 0.08;
        plate.style.transform = "scale(" + s.toFixed(3) + ")";
        plate.style.opacity = String(1 - t * 0.6);
      }
    }
    if (prog) {
      var max = doc.scrollHeight - window.innerHeight;
      prog.style.transform = "scaleX(" + (max > 0 ? Math.min(1, y / max) : 0) + ")";
    }
    ticking = false;
  }
  window.addEventListener("scroll", function () {
    if (!ticking) { ticking = true; requestAnimationFrame(update); }
  }, { passive: true });
  update();
})();
