// 静态博客构建脚本:posts/*.md -> dist/
const fs = require("fs");
const path = require("path");
const { marked } = require("marked");

const root = path.join(__dirname, "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8"));
const postsDir = path.join(root, "posts");
const outDir = path.join(root, "dist");
// BASE_URL 用于部署到子路径(如 /daily-blog),不带结尾斜杠
const base = (process.env.BASE_URL ?? config.baseUrl ?? "").replace(/\/$/, "");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const strip = (html) => html.replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, " ").replace(/\s+/g, " ").trim();
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
function cnDate(d) {
  const t = new Date(d + "T00:00:00Z");
  if (isNaN(t)) return d;
  return `${t.getUTCFullYear()}年${t.getUTCMonth() + 1}月${t.getUTCDate()}日 星期${WEEK[t.getUTCDay()]}`;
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
    meta[key] = val;
  }
  return { meta, body: m[2] };
}

// ---------- 字体:自托管 Noto Serif SC(按字切片,只下载用到的字) ----------
function buildFonts() {
  const fontDir = path.join(outDir, "fonts");
  fs.mkdirSync(fontDir, { recursive: true });
  const sets = [
    ["noto-serif-sc", ["400", "700", "900"]],
    ["unifrakturmaguntia", ["400"]],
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

// ---------- 书封:根据书名生成一张"排版书封" ----------
const PALETTE = [
  ["#7c2a1e", "#f3e7d3"], ["#1e3452", "#efe6d2"], ["#2d4a3a", "#f0e8d5"],
  ["#b07a2a", "#1c1912"], ["#25231e", "#eadfc7"], ["#5b2a44", "#f2e5d8"], ["#3d5a6c", "#f1e9d9"],
];
function hash(s) { let h = 0; for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0; return h; }
function cover(p, cls = "") {
  const name = p.book || p.title;
  const [bg, fg] = PALETTE[hash(name) % PALETTE.length];
  return `<div class="cover ${cls}" style="--c-bg:${bg};--c-fg:${fg};--len:${[...name].length};view-transition-name:cover-${p.issue}" aria-hidden="true">
  <div class="cover-in"><span class="cover-title">${esc(name)}</span>${p.bookAuthor ? `<span class="cover-author">${esc(p.bookAuthor)}</span>` : ""}<span class="cover-mark">每日一书 · ${no(p.issue)}</span></div>
</div>`;
}

function layout({ title, content, desc = config.description, home = false }) {
  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f5f0e6" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#141311" media="(prefers-color-scheme: dark)">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.title)}" href="${base}/feed.xml">
<link rel="stylesheet" href="${base}/fonts.css">
<link rel="stylesheet" href="${base}/style.css">
<script>document.documentElement.classList.add("js")</script>
<script src="${base}/main.js" defer></script>
</head>
<body class="${home ? "is-home" : "is-inner"}">
<div class="progress" aria-hidden="true"></div>
<header class="bar">
  <a class="bar-title" href="${base}/">${esc(config.title)}</a>
  <nav><a href="${base}/">往期</a><a href="${base}/about.html">关于</a><a href="${base}/feed.xml">订阅</a></nav>
</header>
<main>
${content}
</main>
<footer class="foot">
  <div class="foot-plate">${esc(config.title)}</div>
  <p>${esc(config.description)} · ${esc(config.author)} 编辑出品 · © ${new Date().getFullYear()}</p>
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
    // 首页摘录:取前若干段,约 420 字
    let len = 0, n = 0;
    while (n < tokens.length && len < 420) { len += strip(marked.parser(Object.assign([tokens[n]], { links: tokens.links }))).length; n++; }
    const excerpt = marked.parser(Object.assign(tokens.slice(0, n), { links: tokens.links }));
    const q = html.match(/<blockquote>([\s\S]*?)<\/blockquote>/);
    return {
      slug,
      title: meta.title || slug,
      date: meta.date || slug.slice(0, 10),
      book: meta.book || "",
      bookAuthor: meta.bookAuthor || "",
      tags: meta.tags || [],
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
fs.mkdirSync(path.join(outDir, "posts"), { recursive: true });
buildFonts();
if (fs.existsSync(path.join(root, "CNAME"))) fs.copyFileSync(path.join(root, "CNAME"), path.join(outDir, "CNAME"));
for (const f of ["style.css", "main.js"]) fs.copyFileSync(path.join(root, "src", f), path.join(outDir, f));

const url = (p) => `${base}/posts/${p.slug}.html`;
const bookName = (p) => (p.book ? `《${esc(p.book)}》` : "");
const tagHtml = (tags) => tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("");

// ---------- 首页 ----------
const latest = posts[0];
const today = latest ? latest.date : new Date().toISOString().slice(0, 10);
const masthead = `<header class="masthead">
  <div class="ears">
    <div class="ear"><b>今日书目</b><span>${latest ? bookName(latest) || esc(latest.title) : "—"}</span></div>
    <div class="plate">
      <h1 class="nameplate">${esc(config.title)}</h1>
      <div class="plate-en">${esc(config.subtitle)}</div>
    </div>
    <div class="ear"><b>本期阅读</b><span>${latest ? `约 ${latest.minutes} 分钟` : "—"}</span></div>
  </div>
  <div class="dateline">
    <span>${latest ? no(latest.issue) : "No.000"}</span>
    <span>${esc(cnDate(today))}</span>
    <span class="wide">${esc(config.description)}</span>
    <span>定价 零元</span>
  </div>
</header>`;

const front = latest
  ? `<section class="front">
  <div class="lead-head reveal">
    <div class="kicker"><span class="dot"></span>头版 · 今日精选</div>
    <a class="press" href="${url(latest)}"><h2 class="headline" style="view-transition-name:title-${latest.issue}">${esc(latest.title)}</h2></a>
    <p class="standfirst">${esc(latest.summary)}</p>
    <div class="byline"><span>文 / ${esc(config.author)}</span><span>读${bookName(latest)}</span><span>约 ${latest.minutes} 分钟</span></div>
  </div>
  <aside class="side reveal">
    <a class="press tilt" href="${url(latest)}">${cover(latest)}</a>
    <div class="side-info">
      <div class="side-book"><b>${bookName(latest) || esc(latest.title)}</b>${latest.bookAuthor ? `<span>${esc(latest.bookAuthor)} 著</span>` : ""}</div>
      ${latest.quote ? `<blockquote class="side-quote">${esc(latest.quote)}</blockquote>` : ""}
      <div class="tags">${tagHtml(latest.tags)}</div>
    </div>
  </aside>
  <div class="lead-body reveal">
    <div class="excerpt prose${latest.nodrop ? " nodrop" : ""}">${latest.excerpt}</div>
    <a class="cta press" href="${url(latest)}">续读全文<i>→</i></a>
  </div>
</section>`
  : `<p class="empty">还没有文章。运行 <code>npm run new</code> 写第一篇吧。</p>`;

const rest = posts.slice(1);
const archive = rest.length
  ? `<section class="archive">
  <h3 class="section-label"><span>往期回顾</span></h3>
  <div class="columns">
${rest
  .map(
    (p) => `    <article class="item reveal">
      <a class="press" href="${url(p)}">
        ${cover(p, "mini")}
        <div class="item-text">
          <div class="item-no">${no(p.issue)} · ${esc(p.date)}</div>
          <h4 style="view-transition-name:title-${p.issue}">${esc(p.title)}</h4>
          <div class="item-book">${bookName(p)}${p.bookAuthor ? " " + esc(p.bookAuthor) : ""}</div>
          <p>${esc(p.summary)}</p>
        </div>
      </a>
    </article>`
  )
  .join("\n")}
  </div>
</section>`
  : "";
fs.writeFileSync(path.join(outDir, "index.html"), layout({ title: `${config.title} · ${config.description}`, content: masthead + front + archive, home: true }));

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
  const content = `<div class="post-layout${hasToc ? " has-toc" : ""}">
<article class="post">
  <header class="post-head">
    <div class="kicker"><span class="dot"></span>${no(p.issue)} · ${esc(cnDate(p.date))}</div>
    <h1 style="view-transition-name:title-${p.issue}">${esc(p.title)}</h1>
    <p class="standfirst">${esc(p.summary)}</p>
    <div class="bookstrip">
      ${cover(p, "small")}
      <div class="bookstrip-info">
        <span class="label">本期书目</span>
        <b>${bookName(p) || esc(p.title)}</b>
        ${p.bookAuthor ? `<span>${esc(p.bookAuthor)} 著</span>` : ""}
        <span class="meta">阅读约 ${p.minutes} 分钟 ${tagHtml(p.tags)}</span>
      </div>
    </div>
  </header>
  <div class="prose${p.nodrop ? " nodrop" : ""}">${p.html}</div>
  <div class="endmark" aria-hidden="true">■</div>
</article>
${tocHtml}
</div>
${nav}`;
  fs.writeFileSync(path.join(outDir, "posts", `${p.slug}.html`), layout({ title: `${p.title} · ${config.title}`, content, desc: p.summary }));
});

// ---------- 关于页 ----------
const aboutPath = path.join(root, "about.md");
const about = fs.existsSync(aboutPath) ? marked.parse(parseFrontMatter(fs.readFileSync(aboutPath, "utf8")).body) : "";
fs.writeFileSync(
  path.join(outDir, "about.html"),
  layout({
    title: `关于 · ${config.title}`,
    content: `<article class="post"><header class="post-head"><div class="kicker"><span class="dot"></span>ABOUT</div><h1>关于本刊</h1></header><div class="prose">${about}</div><div class="endmark" aria-hidden="true">■</div></article>`,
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
