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

// ---------- 书封:根据书名生成一张极简书封 ----------
// 每本书一个专属深色:牛津蓝 / 波尔多红 / 英国赛车绿 / 石墨 / 茄紫 / 石油蓝 / 干邑棕
const PALETTE = ["#14284b", "#5b1a24", "#173f2f", "#26272b", "#3a2440", "#134452", "#5a3a22"];
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }
const bookColor = (p) => p.color || PALETTE[hash(p.book || p.title) % PALETTE.length];
function coverFace(p) {
  const name = p.book || p.title;
  return `<div class="cover-in"><span class="cover-title">${esc(name)}</span>${p.bookAuthor ? `<span class="cover-author">${esc(p.bookAuthor)}</span>` : ""}<span class="cover-mark">每日一书 · ${no(p.issue)}</span></div>`;
}
// 平面小书封(列表用)
function cover(p, cls = "") {
  return `<div class="cover ${cls}" style="--c-bg:${bookColor(p)};--len:${[...(p.book || p.title)].length};view-transition-name:cover-${p.issue}" aria-hidden="true">${coverFace(p)}</div>`;
}
// 3D 立体书(封面区用)
function book3d(p) {
  return `<div class="book3d" style="--c-bg:${bookColor(p)};--len:${[...(p.book || p.title)].length}" aria-hidden="true"><div class="cover">${coverFace(p)}</div></div>`;
}
const chapters = (p) => p.toc.filter((t) => t.level === 3).length || p.toc.length;
const stats = (p) => `<dl class="stats">
        <div><dt>章节</dt><dd class="num">${chapters(p)}</dd></div>
        <div><dt>阅读</dt><dd class="num">${p.minutes}<small>分钟</small></dd></div>
        <div><dt>要点</dt><dd class="num">${p.points.length || Math.min(6, chapters(p))}</dd></div>
      </dl>`;

// 静态资源加版本号(按内容哈希),改了样式后浏览器会立刻拿到新文件,不再用旧缓存
const ver = (f) => crypto.createHash("md5").update(fs.readFileSync(path.join(root, "src", f))).digest("hex").slice(0, 8);
const V = { css: ver("style.css"), js: ver("main.js") };

const url = (p) => `${base}/posts/${p.slug}.html`;
const catUrl = (slug) => `${base}/category/${slug}.html`;

function layout({ title, content, desc = config.description, page = "", active = "" }) {
  const nav = [[`${base}/`, "今日", "home"], ...CATS.map(([s, n]) => [catUrl(s), n, s]), [`${base}/archive.html`, "往期", "archive"]]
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
<link rel="alternate" type="application/rss+xml" title="${esc(config.title)}" href="${base}/feed.xml">
<link rel="stylesheet" href="${base}/fonts.css?v=2">
<link rel="stylesheet" href="${base}/style.css?v=${V.css}">
<script>document.documentElement.classList.add("js")</script>
<script src="${base}/main.js?v=${V.js}" defer></script>
</head>
<body class="${page}">
<div class="progress" aria-hidden="true"></div>
<header class="bar">
  <a class="bar-side" href="${base}/">今日</a>
  <a class="bar-title" href="${base}/">${esc(config.title)}</a>
  <a class="bar-side right" href="${base}/archive.html">往期</a>
</header>
${content.includes("<!--SECTIONS-->") ? `<main>\n${content.replace("<!--SECTIONS-->", sections)}\n</main>` : `${sections}\n<main>\n${content}\n</main>`}
<footer class="foot">
  <div class="foot-plate">${esc(config.title)}<span>${esc(config.subtitle)}</span></div>
  <nav class="foot-nav"><a href="${base}/about.html">关于本刊</a><a href="${base}/archive.html">往期</a><a href="${base}/feed.xml">RSS 订阅</a></nav>
  <p>© ${new Date().getFullYear()} ${esc(config.title)} · ${esc(config.description)} · ${esc(config.author)}</p>
</footer>
</body>
</html>
`;
}

// ---------- 读取文章 ----------
const posts = fs
  .readdirSync(postsDir)
  .filter((f) => f.endsWith(".md"))
  .map((file) => {
    const { meta, body } = parseFrontMatter(fs.readFileSync(path.join(postsDir, file), "utf8"));
    const slug = file.replace(/\.md$/, "");
    const tokens = marked.lexer(body);
    const toc = [];
    let hn = 0;
    const html = marked
      .parser(tokens)
      .replace(/<h([23])>([\s\S]*?)<\/h\1>/g, (_, lv, inner) => {
        const id = `s${++hn}`;
        toc.push({ level: +lv, id, text: strip(inner) });
        return `<h${lv} id="${id}">${inner}</h${lv}>`;
      })
      .replace(/<table>([\s\S]*?)<\/table>/g, '<div class="table-wrap"><table>$1</table></div>');
    const plain = strip(html);
    // 首页摘录:取开头若干段,约 360 字
    let len = 0, n = 0;
    while (n < tokens.length && len < 360) { len += strip(marked.parser(Object.assign([tokens[n]], { links: tokens.links }))).length; n++; }
    const excerpt = marked.parser(Object.assign(tokens.slice(0, n), { links: tokens.links }));
    const q = html.match(/<blockquote>([\s\S]*?)<\/blockquote>/);
    return {
      slug,
      title: meta.title || slug,
      date: meta.date || slug.slice(0, 10),
      book: meta.book || "",
      bookAuthor: meta.bookAuthor || "",
      category: meta.category || "",
      color: meta.color || "",
      tags: meta.tags || [],
      points: meta.points || [],
      draft: meta.draft || "",
      quote: meta.quote || (q ? strip(q[1]) : ""),
      summary: meta.summary || plain.slice(0, 100) + (plain.length > 100 ? "…" : ""),
      minutes: Math.max(1, Math.ceil(plain.length / 350)),
      nodrop: /^<p>[《“「『（("'‘]/.test(html.trim()),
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
        <h3 style="view-transition-name:title-${p.issue}">${esc(p.title)}</h3>
        <div class="row-book">${bookName(p)}${p.bookAuthor ? ` ${esc(p.bookAuthor)}` : ""}<span>约 ${p.minutes} 分钟</span></div>
        <p>${esc(p.summary)}</p>
      </div>
      ${cover(p, "mini")}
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
  <div class="utility">
    <span>${esc(cnDate(today))}</span>
    <span class="u-mid greet" data-book="${latest ? bookName(latest) : ""}">${latest ? `今日书目 ${bookName(latest) || esc(latest.title)}` : ""}</span>
    <span class="num">${latest ? no(latest.issue) : "No.000"}</span>
  </div>
  <div class="plate">
    <span class="ear num">VOL. I</span>
    <div class="plate-c">
      <h1 class="nameplate">${esc(config.title)}</h1>
      <div class="plate-en">${esc(config.subtitle)}</div>
    </div>
    <span class="ear num">${latest ? no(latest.issue) : ""}</span>
  </div>
</header>`;

const tickerItems = latest ? (latest.points.length ? latest.points : latest.toc.filter((t) => t.level === 3).map((t) => t.text)).map((t) => `<span>${esc(t)}</span>`).join("") : "";
const ticker = tickerItems
  ? `<div class="ticker full" aria-label="今日要点"><div class="ticker-label"><i></i>今日要点</div><div class="ticker-track"><div class="ticker-move">${tickerItems}${tickerItems.replace(/<span>/g, '<span aria-hidden="true">')}</div></div></div>`
  : "";

const hero = latest
  ? `<section class="hero full" style="--book:${bookColor(latest)}">
  <div class="hero-num num" aria-hidden="true">${String(latest.issue).padStart(3, "0")}</div>
  <div class="hero-in">
    <a class="hero-book tilt press" style="view-transition-name:cover-${latest.issue}" href="${url(latest)}">${book3d(latest)}</a>
    <div class="hero-text">
      <div class="hero-kicker">今日头版${latest.category ? ` · ${esc(latest.category)}` : ""}</div>
      <a href="${url(latest)}"><h2 class="hero-title" style="view-transition-name:title-${latest.issue}">${esc(latest.title)}</h2></a>
      <p class="hero-dek">${esc(latest.summary)}</p>
      ${stats(latest)}
      <a class="hero-cta press" href="${url(latest)}">开始阅读<span>${bookName(latest)}</span><i>→</i></a>
    </div>
  </div>
</section>`
  : `<p class="empty">第一期即将出版。</p>`;

const front = latest
  ? `<section class="front">
  <aside class="brief reveal">
    <h2 class="col-head">要点速览</h2>
    <ol class="brief-list">${pointsList(latest)}</ol>
  </aside>
  <div class="lead-body reveal">
    <h2 class="col-head">导读</h2>
    <div class="excerpt prose${latest.nodrop ? " nodrop" : ""}">${latest.excerpt}</div>
    <a class="cta press" href="${url(latest)}">继续阅读全文<i>→</i></a>
  </div>
  <aside class="side reveal">
    <h2 class="col-head">本期金句</h2>
    ${latest.quote ? `<blockquote class="side-quote">${esc(latest.quote)}</blockquote>` : ""}
    <div class="side-book"><b>${bookName(latest) || esc(latest.title)}</b>${latest.bookAuthor ? `<span>${esc(latest.bookAuthor)} 著</span>` : ""}</div>
  </aside>
</section>`
  : "";

const rest = posts.slice(1, 11);
const archive = rest.length
  ? `<section class="more"><h2 class="sec-head"><span>往期精选</span><a href="${base}/archive.html">全部往期 →</a></h2>${listHtml(rest)}</section>`
  : "";
fs.writeFileSync(
  path.join(outDir, "index.html"),
  layout({ title: `${config.title} · ${config.description}`, content: masthead + "<!--SECTIONS-->" + ticker + hero + front + archive, page: "is-home", active: "home" })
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
  const nav = `<nav class="post-nav">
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
  const content = `<header class="hero hero-post full" style="--book:${bookColor(p)}">
  <div class="hero-num num" aria-hidden="true">${String(p.issue).padStart(3, "0")}</div>
  <div class="hero-in">
    <div class="hero-book tilt" style="view-transition-name:cover-${p.issue}">${book3d(p)}</div>
    <div class="hero-text">
      <div class="hero-kicker">${catLink(p) || "全书精华"}<span class="num">${no(p.issue)}</span></div>
      <h1 class="hero-title" style="view-transition-name:title-${p.issue}">${esc(p.title)}</h1>
      <p class="hero-dek">${esc(p.summary)}</p>
      ${stats(p)}
    </div>
  </div>
</header>
<div class="post-layout${hasToc ? " has-toc" : ""}">
<article class="post">
  <div class="post-head">
    <dl class="credits">
      <div><dt>本期书目</dt><dd>${bookName(p) || esc(p.title)}${p.bookAuthor ? ` ${esc(p.bookAuthor)} 著` : ""}</dd></div>
      <div><dt>撰文</dt><dd>${esc(config.author)}</dd></div>
      <div><dt>出版</dt><dd>${esc(cnDate(p.date))}</dd></div>
    </dl>
    ${points ? `<section class="keypoints"><h2>要点速览</h2><ol>${points}</ol></section>` : ""}
  </div>
  <div class="prose${p.nodrop ? " nodrop" : ""}">${p.html}</div>
  <div class="endmark" aria-hidden="true">■</div>
</article>
${tocHtml}
</div>
${nav}`;
  fs.writeFileSync(
    path.join(outDir, "posts", `${p.slug}.html`),
    layout({ title: `${p.title} · ${config.title}`, content, desc: p.summary, page: "is-inner is-post", active: catSlug(p.category) || "" })
  );
});

// ---------- 关于页 ----------
const aboutPath = path.join(root, "about.md");
const about = fs.existsSync(aboutPath) ? marked.parse(parseFrontMatter(fs.readFileSync(aboutPath, "utf8")).body) : "";
fs.writeFileSync(
  path.join(outDir, "about.html"),
  layout({
    title: `关于 · ${config.title}`,
    content: `<div class="post-layout"><article class="post"><header class="post-head"><div class="kicker">ABOUT</div><h1>关于本刊</h1></header><div class="prose">${about}</div><div class="endmark" aria-hidden="true">■</div></article></div>`,
    page: "is-inner",
  })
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
