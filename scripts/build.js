// 静态博客构建脚本:posts/*.md -> dist/
const fs = require("fs");
const path = require("path");
const { marked } = require("marked");
const crypto = require("crypto");

const root = path.join(__dirname, "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8"));
const postsDir = path.join(root, "posts");
const outDir = path.join(root, "dist");
// BASE_URL 用于部署到子路径(如 /daily-blog),不带结尾斜杠
const base = (process.env.BASE_URL ?? config.baseUrl ?? "").replace(/\/$/, "");

// 栏目:front matter 里的 category 填中文名
const CATS = [
  ["business", "商业"], ["psychology", "心理"], ["history", "历史"], ["science", "科学"],
  ["philosophy", "哲学"], ["society", "社会"], ["biography", "传记"], ["literature", "文学"],
];
const catSlug = (name) => (CATS.find((c) => c[1] === name) || [])[0];

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const strip = (html) => html.replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim();
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
function cnDate(d, withWeek = true) {
  const t = new Date(d + "T00:00:00Z");
  if (isNaN(t)) return d;
  const s = `${t.getUTCFullYear()}年${t.getUTCMonth() + 1}月${t.getUTCDate()}日`;
  return withWeek ? `${s} 星期${WEEK[t.getUTCDay()]}` : s;
}
const no = (n) => "No." + String(n).padStart(3, "0");

function parseFrontMatter(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(":");
    if (i < 0) continue;
    const key = line.slice(0, i).trim();
    let val = line.slice(i + 1).trim().replace(/^["']|["']$/g, "");
    if (key === "tags") val = val.replace(/^\[|\]$/g, "").split(",").map((t) => t.trim()).filter(Boolean);
    if (key === "points") val = val.split("|").map((t) => t.trim()).filter(Boolean);
    meta[key] = val;
  }
  return { meta, body: m[2] };
}

// ---------- 字体:自托管(按字切片,只下载页面用到的字) ----------
function buildFonts() {
  const fontDir = path.join(outDir, "fonts");
  fs.mkdirSync(fontDir, { recursive: true });
  const sets = [
    ["noto-serif-sc", ["400", "700", "900"]],
    ["playfair-display", ["400", "700", "900", "400-italic"]],
  ];
  let css = "";
  for (const [pkg, weights] of sets) {
    const dir = path.join(root, "node_modules", "@fontsource", pkg);
    for (const w of weights) {
      const src = fs.readFileSync(path.join(dir, `${w}.css`), "utf8");
      css += src.replace(
        /url\(\.\/files\/([^)]+?\.woff2)\) format\('woff2'\)(?:,\s*url\(\.\/files\/[^)]+?\.woff\) format\('woff'\))?/g,
        (_, file) => {
          fs.copyFileSync(path.join(dir, "files", file), path.join(fontDir, file));
          return `url(${base}/fonts/${file}) format('woff2')`;
        }
      );
    }
  }
  fs.writeFileSync(path.join(outDir, "fonts.css"), css);
}

// 佐读:根据阅读时长,自动配一杯/一壶
const pairing = (m) => (m <= 10 ? "一杯意式浓缩" : m <= 20 ? "一杯澳白" : m <= 30 ? "一杯手冲咖啡" : m <= 45 ? "一壶伯爵红茶" : "一壶红茶，配一块蛋糕");
// 扉页:只用排版呈现本期书目(不画假封面)
function titlePage(p) {
  const en = [p.bookAuthorEn, p.bookYear].filter(Boolean).join(" · ");
  return `<div class="titlepage">
  <div class="tp-label">本期书目 <em>The Book</em></div>
  <div class="tp-title">${esc(p.book || p.title)}</div>
  ${p.bookEn ? `<div class="tp-en">${esc(p.bookEn)}</div>` : ""}
  <div class="tp-rule"></div>
  ${p.bookAuthor ? `<div class="tp-author">${esc(p.bookAuthor)}</div>` : ""}
  ${en ? `<div class="tp-author-en">${esc(en)}</div>` : ""}
</div>`;
}

// 静态资源加版本号(按内容哈希),改了样式后浏览器会立刻拿到新文件,不再用旧缓存
const ver = (f) => crypto.createHash("md5").update(fs.readFileSync(path.join(root, "src", f))).digest("hex").slice(0, 8);
const V = { css: ver("style.css"), js: ver("main.js") };

const url = (p) => `${base}/posts/${p.slug}.html`;
const catUrl = (slug) => `${base}/category/${slug}.html`;

// ---------- 中文按词换行 ----------
// 浏览器默认按单字换行,会把“提示”“养成”这样的词拆在两行。
// 构建时用分词把正文切成词,只在词与词之间插入换行点 <wbr>,配合 CSS 的 word-break: keep-all,词内部不再断开。
const SEG = new Intl.Segmenter("zh", { granularity: "word" });
const HAN = /\p{Script=Han}/u;
function wordBreaks(text) {
  let out = "";
  for (const { segment } of SEG.segment(text)) {
    if (out && HAN.test(out.slice(-1)) && HAN.test(segment[0])) out += "<wbr>";
    out += segment;
  }
  return out;
}
function wbHtml(html) {
  let skip = 0;
  return html
    .split(/(<[^>]+>)/)
    .map((part) => {
      if (part.startsWith("<")) {
        const m = part.match(/^<(\/?)(pre|code|script|style|textarea|title|svg)\b/i);
        if (m) skip += m[1] ? -1 : 1;
        return part;
      }
      return skip > 0 ? part : wordBreaks(part);
    })
    .join("");
}

function layout({ title, content, desc = config.description, page = "", active = "", path: pagePath = "/" }) {
  content = wbHtml(content);
  const nav = [[`${base}/`, "今日", "home"], ...CATS.filter(([, n]) => posts.some((p) => p.category === n)).map(([s, n]) => [catUrl(s), n, s]), [`${base}/archive.html`, "往期", "archive"]]
    .map(([href, name, key]) => `<a href="${href}"${key === active ? ' class="on" aria-current="page"' : ""}>${name}</a>`)
    .join("");
  const sections = `<nav class="sections" aria-label="栏目"><div class="sections-in">${nav}</div></nav>`;
  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1012" media="(prefers-color-scheme: dark)">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<meta property="og:type" content="${page.includes("is-post") ? "article" : "website"}">
<meta property="og:site_name" content="${esc(config.title)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${process.env.SITE_URL || ""}${base}${pagePath}">
<meta property="og:image" content="${process.env.SITE_URL || ""}${base}/icons/og.png">
<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="32x32" href="${base}/icons/icon-32.png">
<link rel="apple-touch-icon" href="${base}/icons/icon-180.png">
<link rel="manifest" href="${base}/manifest.webmanifest">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${esc(config.title)}">
<meta name="apple-mobile-web-app-status-bar-style" content="default">
<link rel="alternate" type="application/rss+xml" title="${esc(config.title)}" href="${base}/feed.xml">
<link rel="stylesheet" href="${base}/fonts.css?v=2">
<link rel="stylesheet" href="${base}/style.css?v=${V.css}">
<script>
document.documentElement.classList.add("js");
// 在页面绘制前应用阅读设置(外观、字号),避免闪一下
try {
  var _t = JSON.parse(localStorage.getItem("dbs:theme") || '"auto"'), _f = JSON.parse(localStorage.getItem("dbs:fs") || "2");
  if (_t === "light" || _t === "dark") document.documentElement.setAttribute("data-theme", _t);
  document.documentElement.style.setProperty("--fs", [0.9, 0.95, 1, 1.08, 1.16][_f] || 1);
} catch (e) {}
// 页面切换方向:进入文章 = 从右推入;返回 = 向右滑走(仿 iOS 导航)
addEventListener("pagereveal", function (e) {
  var a = window.navigation && navigation.activation;
  if (!e.viewTransition || !a || !a.from || !a.entry) return;
  var depth = function (u) { var p = new URL(u).pathname; return p.indexOf("/posts/") > -1 ? 2 : (p.slice(-1) === "/" || p.slice(-10) === "index.html") ? 0 : 1; };
  var f = depth(a.from.url), t = depth(a.entry.url);
  try { e.viewTransition.types.add(t > f ? "forward" : t < f ? "back" : "fade"); } catch (err) {}
});
</script>
<script src="${base}/main.js?v=${V.js}" defer></script>
</head>
<body class="${page}">
<div class="progress" aria-hidden="true"></div>
<header class="bar">
  ${page.includes("is-inner") ? `<a class="bar-side back" href="${base}/">‹ 返回</a>` : "<span></span>"}
  <a class="bar-title" href="${base}/">${esc(config.title)}</a>
  <button type="button" class="bar-side right set-btn" aria-label="阅读设置" aria-expanded="false">Aa</button>
</header>
${content.includes("<!--SECTIONS-->") ? `<main>\n${content.replace("<!--SECTIONS-->", sections)}\n</main>` : `${sections}\n<main>\n${content}\n</main>`}
<footer class="foot">
  <div class="foot-plate">${esc(config.title)}<span>The Daily Book</span></div>
  <nav class="foot-nav"><a href="${base}/about.html">关于本刊</a><a href="${base}/archive.html">往期</a></nav>
  <p class="colophon"><em>Est. MMXXVI</em> · ${esc(config.author)}编辑<br>正文排印 思源宋体 &amp; Playfair Display</p>
  <p>© ${new Date().getFullYear()} ${esc(config.title)}</p>
</footer>
<div class="set-backdrop" data-set-close></div>
<div class="settings" role="dialog" aria-label="阅读设置">
  <div class="sheet-grab" aria-hidden="true"><span></span></div>
  <div class="set-head"><b>阅读设置</b><button type="button" data-set-close>完成</button></div>
  <div class="set-row"><span class="set-label">字号</span><div class="set-size"><button type="button" data-fs="-" aria-label="缩小字号">A</button><div class="set-dots" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></div><button type="button" data-fs="+" aria-label="放大字号">A</button></div></div>
  <div class="set-row"><span class="set-label">外观</span><div class="seg" role="radiogroup" aria-label="外观"><i class="seg-thumb" aria-hidden="true"></i><button type="button" role="radio" data-theme="light">浅色</button><button type="button" role="radio" data-theme="auto">自动</button><button type="button" role="radio" data-theme="dark">深色</button></div></div>
</div>
</body>
</html>
`;
}

// ---------- 读取文章 ----------
const posts = fs
  .readdirSync(postsDir)
  .filter((f) => /\.(md|html)$/.test(f))
  .map((file) => {
    const { meta, body } = parseFrontMatter(fs.readFileSync(path.join(postsDir, file), "utf8"));
    const slug = file.replace(/\.(md|html)$/, "");
    const isHtml = file.endsWith(".html");
    // 文章可以用 HTML(推荐,可使用版式组件,见 docs/写作规范.md)或 Markdown 书写
    const tokens = isHtml ? null : marked.lexer(body);
    const toc = [];
    let hn = 0;
    const html = (isHtml ? body : marked.parser(tokens))
      .replace(/<h([23])((?:\s[^>]*)?)>([\s\S]*?)<\/h\1>/g, (_, lv, attrs, inner) => {
        const id = (attrs.match(/\sid="([^"]+)"/) || [])[1] || `s${++hn}`;
        const label = (attrs.match(/\sdata-toc="([^"]+)"/) || [])[1];
        toc.push({ level: +lv, id, text: label || strip(inner) });
        return `<h${lv} id="${id}"${attrs.replace(/\sid="[^"]*"/, "")}>${inner}</h${lv}>`;
      })
      .replace(/<table>([\s\S]*?)<\/table>/g, '<div class="table-wrap"><table>$1</table></div>');
    const plain = strip(html.replace(/<svg[\s\S]*?<\/svg>/g, ""));
    // 首页摘录:HTML 文章取 <section class="intro">;Markdown 文章取开头约 360 字
    let excerpt;
    if (isHtml) {
      const m = html.match(/<section class="intro">([\s\S]*?)<\/section>/);
      excerpt = m ? m[1] : (html.match(/<p>[\s\S]*?<\/p>/g) || []).slice(0, 2).join("");
    } else {
      let len = 0, n = 0;
      while (n < tokens.length && len < 360) { len += strip(marked.parser(Object.assign([tokens[n]], { links: tokens.links }))).length; n++; }
      excerpt = marked.parser(Object.assign(tokens.slice(0, n), { links: tokens.links }));
    }
    const q = html.match(/<blockquote[^>]*>([\s\S]*?)<\/blockquote>/);
    return {
      slug,
      title: meta.title || slug,
      date: meta.date || slug.slice(0, 10),
      book: meta.book || "",
      bookAuthor: meta.bookAuthor || "",
      bookEn: meta.bookEn || "",
      bookAuthorEn: meta.bookAuthorEn || "",
      bookYear: meta.bookYear || "",
      category: meta.category || "",
      color: meta.color || "",
      tags: meta.tags || [],
      points: meta.points || [],
      draft: meta.draft || "",
      quote: meta.quote || (q ? strip(q[1].replace(/<cite[\s\S]*?<\/cite>/g, "")) : ""),
      summary: meta.summary || plain.slice(0, 100) + (plain.length > 100 ? "…" : ""),
      minutes: Math.max(1, Math.ceil(plain.length / 350)),
      nodrop: /^<p>[《“「『（("'‘]/.test(excerpt.trim()),
      html,
      toc,
      excerpt,
    };
  })
  .filter((p) => !/^(draft|true)$/i.test(p.draft))
  .sort((a, b) => (a.date === b.date ? (a.slug < b.slug ? 1 : -1) : a.date < b.date ? 1 : -1));
posts.forEach((p, i) => (p.issue = posts.length - i)); // 最早一篇为第 1 期

fs.rmSync(outDir, { recursive: true, force: true });
for (const d of ["posts", "category"]) fs.mkdirSync(path.join(outDir, d), { recursive: true });
buildFonts();
if (fs.existsSync(path.join(root, "CNAME"))) fs.copyFileSync(path.join(root, "CNAME"), path.join(outDir, "CNAME"));
for (const f of ["style.css", "main.js"]) fs.copyFileSync(path.join(root, "src", f), path.join(outDir, f));

const bookName = (p) => (p.book ? `《${esc(p.book)}》` : "");
const catLink = (p) => (p.category && catSlug(p.category) ? `<a href="${catUrl(catSlug(p.category))}">${esc(p.category)}</a>` : "");
const pointsList = (p) =>
  (p.points.length ? p.points : p.toc.filter((t) => t.level === 3).slice(0, 6).map((t) => t.text))
    .map((t) => `<li>${esc(t)}</li>`)
    .join("");

// 往期列表(首页 / 往期页 / 栏目页共用)
function listHtml(list) {
  return `<div class="list">
${list
  .map(
    (p) => `  <article class="row reveal">
    <a class="press" href="${url(p)}">
      <div class="row-meta"><span class="num">${no(p.issue)}</span><span>${esc(cnDate(p.date, false))}</span>${p.category ? `<span class="cat">${esc(p.category)}</span>` : ""}</div>
      <div class="row-main">
        <h3>${esc(p.title)}</h3>
        <div class="row-book">${bookName(p)}${p.bookEn ? ` <em>${esc(p.bookEn)}</em>` : ""}${p.bookAuthor ? ` · ${esc(p.bookAuthor)}` : ""}<span>约 ${p.minutes} 分钟</span><span class="read-progress" data-progress="${url(p)}"></span></div>
        <p>${esc(p.summary)}</p>
      </div>
    </a>
  </article>`
  )
  .join("\n")}
</div>`;
}

// ---------- 首页 ----------
const latest = posts[0];
const today = latest ? latest.date : new Date().toISOString().slice(0, 10);
const masthead = `<header class="masthead">
  <div class="plate">
    <div class="plate-top"><em>Vol. I</em><span></span><em>Est. MMXXVI</em><span></span><em>No. ${latest ? String(latest.issue).padStart(3, "0") : "000"}</em></div>
    <h1 class="nameplate">${esc(config.title)}</h1>
    <div class="plate-en">The Daily Book</div>
  </div>
  <div class="dateline">
    <span>${esc(cnDate(today))}</span>
    <span class="greet" data-book="${latest ? bookName(latest) : ""}"></span>
    <span>${latest ? `今日约 ${latest.minutes} 分钟` : ""}</span>
  </div>
</header>`;

const front = latest
  ? `<section class="story reveal">
  <a class="story-book press" href="${url(latest)}">${titlePage(latest)}</a>
  <div class="story-text">
    <div class="kicker">今日${latest.category ? ` · ${esc(latest.category)}` : ""}</div>
    <a href="${url(latest)}"><h2 class="story-title">${esc(latest.title)}</h2></a>
    <p class="dek">${esc(latest.summary)}</p>
    <div class="meta">${bookName(latest)}${latest.bookAuthor ? ` ${esc(latest.bookAuthor)} 著` : ""}<span>约 ${latest.minutes} 分钟</span><span class="read-progress" data-progress="${url(latest)}"></span></div>
    <div class="pairing"><em>Pairing</em>佐读 · ${pairing(latest.minutes)}</div>
    <a class="read press" href="${url(latest)}">阅读全文</a>
  </div>
</section>
<section class="today">
  <div class="today-points reveal">
    <h3 class="label">要点 <em>Highlights</em></h3>
    <ol class="points">${pointsList(latest)}</ol>
  </div>
  <div class="today-excerpt reveal">
    <h3 class="label">导读 <em>Preface</em></h3>
    <div class="excerpt prose${latest.nodrop ? " nodrop" : ""}">${latest.excerpt}</div>
    <a class="more-link" href="${url(latest)}">继续阅读</a>
  </div>
</section>
${latest.quote ? `<figure class="quote reveal"><div class="label">本期金句 <em>Quote of the Day</em></div><blockquote>${esc(latest.quote)}</blockquote><figcaption>${bookName(latest)}</figcaption></figure>` : ""}`
  : `<p class="empty">第一期即将出版。</p>`;

const rest = posts.slice(1, 11);
const archive = rest.length
  ? `<section class="more"><h2 class="sec-head"><span>往期 <em>Archive</em></span><a href="${base}/archive.html">全部往期</a></h2>${listHtml(rest)}</section>`
  : "";
fs.writeFileSync(
  path.join(outDir, "index.html"),
  layout({ title: `${config.title} · ${config.description}`, content: masthead + "<!--SECTIONS-->" + front + archive, page: "is-home", active: "home" })
);

// ---------- 往期 & 栏目页 ----------
function indexPage(file, heading, sub, list, active) {
  const content = `<header class="page-head reveal"><div class="kicker">${esc(sub)}</div><h1>${esc(heading)}</h1></header>
${list.length ? listHtml(list) : `<p class="empty">本栏目即将上线，敬请期待。</p>`}`;
  fs.writeFileSync(path.join(outDir, file), layout({ title: `${heading} · ${config.title}`, content, page: "is-inner", active }));
}
indexPage("archive.html", "往期", `共 ${posts.length} 期`, posts, "archive");
for (const [slug, name] of CATS) {
  const list = posts.filter((p) => p.category === name);
  indexPage(`category/${slug}.html`, name, `栏目 · ${list.length} 期`, list, slug);
}

// ---------- 文章页 ----------
posts.forEach((p, i) => {
  const prev = posts[i + 1], next = posts[i - 1];
  const nav = !prev && !next ? "" : `<nav class="post-nav">
  ${prev ? `<a class="press" href="${url(prev)}"><small>← 上一期 · ${no(prev.issue)}</small><span>${esc(prev.title)}</span></a>` : "<span></span>"}
  ${next ? `<a class="press right" href="${url(next)}"><small>下一期 · ${no(next.issue)} →</small><span>${esc(next.title)}</span></a>` : "<span></span>"}
</nav>`;
  const hasToc = p.toc.length >= 3;
  const tocHtml = hasToc
    ? `<div class="sheet-backdrop" data-close></div>
<aside class="toc" id="toc" aria-label="目录">
  <div class="sheet-grab" aria-hidden="true"><span></span></div>
  <div class="toc-head"><b>目录</b><span>${p.toc.filter((t) => t.level === 3).length || p.toc.length} 节 · 约 ${p.minutes} 分钟</span><button class="toc-close" data-close aria-label="关闭">完成</button></div>
  <ol class="toc-list">
${p.toc.map((t) => `    <li class="lv${t.level}"><a href="#${t.id}" data-id="${t.id}">${esc(t.text)}</a></li>`).join("\n")}
  </ol>
</aside>
<button class="toc-fab" aria-controls="toc" aria-expanded="false">
  <svg viewBox="0 0 36 36" aria-hidden="true"><circle class="ring-bg" cx="18" cy="18" r="15"/><circle class="ring" cx="18" cy="18" r="15" pathLength="100"/></svg>
  <span class="fab-text"><small>目录</small><span class="fab-cur">导读</span></span>
</button>`
    : "";
  const points = pointsList(p);
  const content = `<div class="post-layout${hasToc ? " has-toc" : ""}">
<article class="post">
  <header class="post-head">
    <div class="kicker">${catLink(p) || "全书精华"}<span class="num">${no(p.issue)}</span></div>
    <h1>${esc(p.title)}</h1>
    <p class="dek">${esc(p.summary)}</p>
    <div class="meta">${bookName(p)}${p.bookAuthor ? ` ${esc(p.bookAuthor)} 著` : ""}<span>${esc(cnDate(p.date, false))}</span><span>约 ${p.minutes} 分钟</span></div>
    <div class="pairing"><em>Pairing</em>佐读 · ${pairing(p.minutes)}</div>
    <div class="post-actions">
      <button type="button" class="act act-listen"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4.5v11l9-5.5z"/></svg>听书</button>
      <button type="button" class="act act-share"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5v10M6.5 6 10 2.5 13.5 6M5.5 9H4.5v8.5h11V9h-1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>分享</button>
    </div>
  </header>
  ${titlePage(p)}
  ${points ? `<section class="keypoints"><h2 class="label">要点 <em>Highlights</em></h2><ol class="points">${points}</ol></section>` : ""}
  <div class="prose${p.nodrop ? " nodrop" : ""}">${p.html}</div>
  <div class="endmark">— 完 —</div>
</article>
${tocHtml}
</div>
${nav}`;
  fs.writeFileSync(
    path.join(outDir, "posts", `${p.slug}.html`),
    layout({ title: `${p.title} · ${config.title}`, content, desc: p.summary, path: `/posts/${p.slug}.html`, page: "is-inner is-post", active: catSlug(p.category) || "" })
  );
});

// ---------- 关于页 ----------
const aboutPath = path.join(root, "about.md");
const about = fs.existsSync(aboutPath) ? marked.parse(parseFrontMatter(fs.readFileSync(aboutPath, "utf8")).body) : "";
fs.writeFileSync(
  path.join(outDir, "about.html"),
  layout({
    title: `关于 · ${config.title}`,
    content: `<div class="post-layout"><article class="post"><header class="post-head"><div class="kicker">ABOUT</div><h1>关于本刊</h1></header><div class="prose">${about}</div><div class="endmark">— 完 —</div></article></div>`,
    page: "is-inner",
  })
);

// ---------- 图标 / 主屏幕 / 离线 ----------
fs.mkdirSync(path.join(outDir, "icons"), { recursive: true });
for (const f of fs.readdirSync(path.join(root, "src", "icons"))) fs.copyFileSync(path.join(root, "src", "icons", f), path.join(outDir, "icons", f));
fs.writeFileSync(
  path.join(outDir, "manifest.webmanifest"),
  JSON.stringify({
    name: config.title, short_name: config.title, description: config.description, lang: config.lang,
    start_url: `${base}/`, scope: `${base}/`, display: "standalone", background_color: "#ffffff", theme_color: "#ffffff",
    icons: [192, 512].map((n) => ({ src: `${base}/icons/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })),
  }, null, 2)
);
const pages = [`${base}/`, `${base}/archive.html`, `${base}/about.html`, ...posts.map(url)];
const assets = [`${base}/style.css?v=${V.css}`, `${base}/main.js?v=${V.js}`, `${base}/fonts.css?v=2`, `${base}/icons/icon-192.png`];
const swVersion = crypto.createHash("md5").update(JSON.stringify([pages, assets, posts.map((p) => p.date + p.title)])).digest("hex").slice(0, 10);
fs.writeFileSync(
  path.join(outDir, "sw.js"),
  `// 离线阅读:页面联网优先(总能看到最新一期),静态资源缓存优先;每次发布自动更新缓存版本
const VERSION = "${swVersion}";
const CACHE = "dbs-" + VERSION;
const PAGES = ${JSON.stringify(pages)};
const ASSETS = ${JSON.stringify(assets)};
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS).then(() => Promise.all(PAGES.map((u) => c.add(u).catch(() => {}))))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("dbs-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET" || new URL(req.url).origin !== location.origin) return;
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })
        .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match(PAGES[0])))
    );
    return;
  }
  e.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }))
  );
});
`
);

// ---------- RSS ----------
const siteUrl = process.env.SITE_URL || "";
const items = posts
  .slice(0, 20)
  .map(
    (p) => `<item><title>${esc(p.title)}</title><link>${siteUrl}${url(p)}</link><guid>${siteUrl}${url(p)}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`
  )
  .join("\n");
fs.writeFileSync(
  path.join(outDir, "feed.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(config.title)}</title><link>${siteUrl}${base}/</link><description>${esc(config.description)}</description>\n${items}\n</channel></rss>\n`
);

console.log(`构建完成:${posts.length} 篇文章 -> dist/`);
