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
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
function cnDate(d) {
  const t = new Date(d + "T00:00:00Z");
  if (isNaN(t)) return d;
  return `${t.getUTCFullYear()}年${t.getUTCMonth() + 1}月${t.getUTCDate()}日 星期${WEEK[t.getUTCDay()]}`;
}
const pad = (n) => String(n).padStart(3, "0");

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

function layout({ title, content, desc = config.description, home = false }) {
  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f3eee2" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#15130f" media="(prefers-color-scheme: dark)">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.title)}" href="${base}/feed.xml">
<link rel="stylesheet" href="${base}/style.css">
<script>document.documentElement.classList.add("js")</script>
<script src="${base}/main.js" defer></script>
</head>
<body class="${home ? "is-home" : "is-inner"}">
<div class="progress" aria-hidden="true"></div>
<header class="bar">
  <a class="bar-title" href="${base}/">${esc(config.title)}</a>
  <nav><a href="${base}/">往期</a><a href="${base}/about.html">关于</a><a href="${base}/feed.xml">RSS</a></nav>
</header>
<main>
${content}
</main>
<footer class="foot">
  <div class="rule-double"></div>
  <p>${esc(config.title)} · ${esc(config.description)} · ${esc(config.author)} 编辑 · © ${new Date().getFullYear()}</p>
</footer>
</body>
</html>
`;
}

// 读取文章
const posts = fs
  .readdirSync(postsDir)
  .filter((f) => f.endsWith(".md"))
  .map((file) => {
    const { meta, body } = parseFrontMatter(fs.readFileSync(path.join(postsDir, file), "utf8"));
    const slug = file.replace(/\.md$/, "");
    const date = meta.date || slug.slice(0, 10);
    const plain = body.replace(/[#>*`\[\]()!_-]/g, "").replace(/\s+/g, " ").trim();
    return {
      slug,
      title: meta.title || slug,
      date,
      book: meta.book || "",
      bookAuthor: meta.bookAuthor || "",
      tags: meta.tags || [],
      draft: meta.draft || "",
      summary: meta.summary || plain.slice(0, 100) + (plain.length > 100 ? "…" : ""),
      html: marked.parse(body),
    };
  })
  .filter((p) => !/^(draft|true)$/i.test(p.draft))
  .sort((a, b) => (a.date === b.date ? (a.slug < b.slug ? 1 : -1) : a.date < b.date ? 1 : -1));
// 期号:最早一篇为第 1 期
posts.forEach((p, i) => (p.issue = posts.length - i));

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "posts"), { recursive: true });
if (fs.existsSync(path.join(root, "CNAME"))) fs.copyFileSync(path.join(root, "CNAME"), path.join(outDir, "CNAME"));
for (const f of ["style.css", "main.js"]) fs.copyFileSync(path.join(root, "src", f), path.join(outDir, f));

const url = (p) => `${base}/posts/${p.slug}.html`;
const bookLine = (p) => (p.book ? `《${esc(p.book)}》${p.bookAuthor ? " · " + esc(p.bookAuthor) : ""}` : "");
const tagHtml = (tags) => tags.map((t) => `<span class="tag">${esc(t)}</span>`).join("");

// 首页
const latest = posts[0];
const rest = posts.slice(1);
const masthead = `<section class="masthead">
  <div class="dateline"><span>第 ${latest ? pad(latest.issue) : "000"} 期</span><span>${esc(cnDate(latest ? latest.date : new Date().toISOString().slice(0, 10)))}</span><span>${esc(config.description)}</span></div>
  <div class="rule-thick"></div>
  <h1 class="nameplate">${esc(config.title)}</h1>
  <div class="nameplate-sub">${esc(config.subtitle)}</div>
  <div class="rule-double"></div>
</section>`;

const lead = latest
  ? `<article class="lead reveal">
  <a class="card" href="${url(latest)}">
    <div class="kicker">今日精选 · ${bookLine(latest)}</div>
    <h2>${esc(latest.title)}</h2>
    <p class="standfirst">${esc(latest.summary)}</p>
    <div class="byline"><span>第 ${pad(latest.issue)} 期</span>${tagHtml(latest.tags)}<span class="more">阅读全文 <i>→</i></span></div>
  </a>
</article>`
  : `<p class="empty">还没有文章。运行 <code>npm run new</code> 写第一篇吧。</p>`;

const archive = rest.length
  ? `<section class="archive">
  <h3 class="section-label"><span>往期回顾</span></h3>
  <div class="columns">
${rest
  .map(
    (p) => `    <article class="item reveal">
      <a class="card" href="${url(p)}">
        <div class="kicker">第 ${pad(p.issue)} 期 · ${esc(p.date)}</div>
        <h4>${esc(p.title)}</h4>
        <div class="book">${bookLine(p)}</div>
        <p>${esc(p.summary)}</p>
      </a>
    </article>`
  )
  .join("\n")}
  </div>
</section>`
  : "";
fs.writeFileSync(path.join(outDir, "index.html"), layout({ title: `${config.title} · ${config.description}`, content: masthead + lead + archive, home: true }));

// 文章页
posts.forEach((p, i) => {
  const prev = posts[i + 1], next = posts[i - 1];
  const nav = `<nav class="post-nav">
  ${prev ? `<a class="card" href="${url(prev)}"><small>← 上一期</small><span>${esc(prev.title)}</span></a>` : "<span></span>"}
  ${next ? `<a class="card right" href="${url(next)}"><small>下一期 →</small><span>${esc(next.title)}</span></a>` : "<span></span>"}
</nav>`;
  const content = `<article class="post">
<div class="kicker">${bookLine(p) || "每日精选"}</div>
<h1>${esc(p.title)}</h1>
<p class="standfirst">${esc(p.summary)}</p>
<div class="byline"><span>第 ${pad(p.issue)} 期</span><span>${esc(cnDate(p.date))}</span>${tagHtml(p.tags)}</div>
<div class="rule-double"></div>
<div class="prose">${p.html}</div>
</article>
${nav}`;
  fs.writeFileSync(path.join(outDir, "posts", `${p.slug}.html`), layout({ title: `${p.title} · ${config.title}`, content, desc: p.summary }));
});

// 关于页
const aboutPath = path.join(root, "about.md");
const about = fs.existsSync(aboutPath) ? marked.parse(parseFrontMatter(fs.readFileSync(aboutPath, "utf8")).body) : "";
fs.writeFileSync(
  path.join(outDir, "about.html"),
  layout({ title: `关于 · ${config.title}`, content: `<article class="post"><div class="kicker">ABOUT</div><h1>关于本刊</h1><div class="rule-double"></div><div class="prose">${about}</div></article>` })
);

// RSS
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
