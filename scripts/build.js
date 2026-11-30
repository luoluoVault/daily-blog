// 静态博客构建脚本:posts/*.md -> dist/
const fs = require("fs");
const path = require("path");
const { marked } = require("marked");

const root = path.join(__dirname, "..");
const config = JSON.parse(fs.readFileSync(path.join(root, "site.config.json"), "utf8"));
const postsDir = path.join(root, "posts");
const outDir = path.join(root, "dist");
// BASE_URL 可用于部署到子路径(如 /daily-blog),不带结尾斜杠
const base = (process.env.BASE_URL ?? config.baseUrl ?? "").replace(/\/$/, "");

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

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

function layout({ title, content, desc = config.description }) {
  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="alternate" type="application/rss+xml" title="${esc(config.title)}" href="${base}/feed.xml">
<link rel="stylesheet" href="${base}/style.css">
</head>
<body>
<header class="site-header">
  <a class="site-title" href="${base}/">${esc(config.title)}</a>
  <nav><a href="${base}/">文章</a><a href="${base}/about.html">关于</a><a href="${base}/feed.xml">RSS</a></nav>
</header>
<main>
${content}
</main>
<footer class="site-footer">© ${new Date().getFullYear()} ${esc(config.author)} · ${esc(config.description)}</footer>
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
      tags: meta.tags || [],
      draft: meta.draft || "",
      summary: meta.summary || plain.slice(0, 100) + (plain.length > 100 ? "…" : ""),
      html: marked.parse(body),
    };
  })
  .filter((p) => !/^(draft|true)$/i.test(p.draft || ""))
  .sort((a, b) => (a.date < b.date ? 1 : -1));

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(path.join(outDir, "posts"), { recursive: true });
if (fs.existsSync(path.join(root, "CNAME"))) fs.copyFileSync(path.join(root, "CNAME"), path.join(outDir, "CNAME"));
fs.copyFileSync(path.join(root, "src", "style.css"), path.join(outDir, "style.css"));

const tagHtml = (tags) => tags.map((t) => `<span class="tag">#${esc(t)}</span>`).join(" ");

// 首页
const list = posts
  .map(
    (p) => `<article class="post-item">
  <h2><a href="${base}/posts/${p.slug}.html">${esc(p.title)}</a></h2>
  <div class="meta"><time>${esc(p.date)}</time> ${tagHtml(p.tags)}</div>
  <p>${esc(p.summary)}</p>
</article>`
  )
  .join("\n");
fs.writeFileSync(
  path.join(outDir, "index.html"),
  layout({ title: config.title, content: list || "<p>还没有文章。运行 <code>npm run new</code> 写第一篇吧。</p>" })
);

// 文章页
posts.forEach((p, i) => {
  const prev = posts[i + 1], next = posts[i - 1];
  const nav = `<nav class="post-nav">${prev ? `<a href="${base}/posts/${prev.slug}.html">← ${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a href="${base}/posts/${next.slug}.html">${esc(next.title)} →</a>` : ""}</nav>`;
  const content = `<article class="post">
<h1>${esc(p.title)}</h1>
<div class="meta"><time>${esc(p.date)}</time> ${tagHtml(p.tags)}</div>
<div class="prose">${p.html}</div>
</article>
${nav}`;
  fs.writeFileSync(path.join(outDir, "posts", `${p.slug}.html`), layout({ title: `${p.title} · ${config.title}`, content, desc: p.summary }));
});

// 关于页
const aboutPath = path.join(root, "about.md");
const about = fs.existsSync(aboutPath) ? marked.parse(parseFrontMatter(fs.readFileSync(aboutPath, "utf8")).body) : "";
fs.writeFileSync(path.join(outDir, "about.html"), layout({ title: `关于 · ${config.title}`, content: `<article class="post"><h1>关于</h1><div class="prose">${about}</div></article>` }));

// RSS
const siteUrl = process.env.SITE_URL || "";
const items = posts
  .slice(0, 20)
  .map(
    (p) => `<item><title>${esc(p.title)}</title><link>${siteUrl}${base}/posts/${p.slug}.html</link><guid>${siteUrl}${base}/posts/${p.slug}.html</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`
  )
  .join("\n");
fs.writeFileSync(
  path.join(outDir, "feed.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(config.title)}</title><link>${siteUrl}${base}/</link><description>${esc(config.description)}</description>\n${items}\n</channel></rss>\n`
);

console.log(`构建完成:${posts.length} 篇文章 -> dist/`);
