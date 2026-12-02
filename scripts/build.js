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

// 四个主题:文章的 section、书的 category 填其中之一;“读书”是书的形式页
const TOPICS = [["learning", "学习"], ["expression", "表达"], ["self", "自我管理"], ["thinking", "思维与决策"]];
const CATS = [...TOPICS, ["books", "读书"]];
// 标签:固定词表,每篇挂两三个(学 Farnam Street 的标签,让文章之间连成网)
const TAGS = ["心理模型", "决策", "思考", "哲学", "心理学", "人性", "人物", "历史", "科学", "学习", "记忆", "阅读", "写作", "沟通", "专注", "习惯", "情绪", "健康", "AI", "理财", "书籍"];
const tagUrl = (t) => `${base}/tags/${encodeURIComponent(t)}.html`;
// 菜单里每个主题下面的一句话
const CAT_DESC = {
  学习: "学得更快，记得更牢",
  表达: "说得清楚，写得明白",
  自我管理: "管好时间，也照顾好心情",
  思维与决策: "想得清楚，选得更好",
  读书: "一本书，讲透它最值得的部分",
};
// 主题页开头的导语
const CAT_INTRO = {
  学习: "记忆、复习、笔记、阅读和备考。怎样让学过的东西真的留在脑子里，以及怎样让 AI 帮你学，而不是替你做。",
  表达: "论文和报告、汇报和演讲、邮件和消息，以及怎样和老师、同学、陌生人打交道。把想法说清楚、写明白，是会用一辈子的本事。",
  自我管理: "专注、计划、习惯、情绪、睡眠，还有生活费。把一天过成自己的，也照顾好自己的心情。",
  思维与决策: "思维模型、哲学、人性，以及做决定的方法：怎样看清一件事，怎样判断一条信息靠不靠谱，怎样在不确定里选得更好。",
  读书: "一本对成长有用的书，挑它最值得的部分讲透：在说什么，哪里对你有用，哪里要打折扣。",
};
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
    // 宋体 400 在手机上笔画太细:常规字重(400~600)用 600(SemiBold)的字形;
    // 粗体(700~900)统一用 900(Black),和加粗后的正文仍拉得开
    ["noto-serif-sc", ["600", "900", "400"]],
    ["playfair-display", ["400", "700", "900", "400-italic"]],
  ];
  let css = "";
  for (const [pkg, weights] of sets) {
    const dir = path.join(root, "node_modules", "@fontsource", pkg);
    for (const w of weights) {
      let src = fs.readFileSync(path.join(dir, `${w}.css`), "utf8");
      if (pkg === "noto-serif-sc" && w === "600") src = src.replace(/font-weight: 600;/g, "font-weight: 400 600;");
      if (pkg === "noto-serif-sc" && w === "900") src = src.replace(/font-weight: 900;/g, "font-weight: 700 900;");
      // 大标题专用:真正的 400 常规字重,另起字体名,只用在 28px 以上的标题,正文不受影响
      if (pkg === "noto-serif-sc" && w === "400") src = src.replace(/font-family: 'Noto Serif SC';/g, "font-family: 'Noto Serif SC Display';");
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
const listenUrl = (ed) => `${base}/editions/${ed.date}-listen.html`;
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
  const nav = [[`${base}/`, "今日", "home"], ...CATS.filter(([, n]) => posts.some((p) => p.section === n)).map(([s, n]) => [catUrl(s), n, s]), [`${base}/archive.html`, "往期", "archive"]]
    .map(([href, name, key]) => `<a href="${href}"${key === active ? ' class="on" aria-current="page"' : ""}>${name}</a>`)
    .join("");
  const sections = ""; // 栏目改到左上角菜单里,不再显示横向栏目条
  const secs = TOPICS;
  const menu = `<div class="menu" id="menu" role="dialog" aria-modal="true" aria-label="栏目">
  <div class="menu-top"><button type="button" class="menu-close" aria-label="关闭菜单"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5 5 19"/></svg></button></div>
  <nav class="menu-in">
    <ul class="menu-secs">
${secs.map(([slug, name], i) => `      <li style="--i:${i}"><a class="c${i % 4}${slug === active ? " on" : ""}" href="${catUrl(slug)}"><b>${esc(name)}</b><span>${esc(CAT_DESC[name] || "")}</span></a></li>`).join("\n")}
    </ul>
    <div class="menu-label" style="--i:${secs.length}">探索 <em>Explore</em></div>
    <ul class="menu-more">
      <li style="--i:${secs.length + 1}"><a href="${base}/"${active === "home" ? ' class="on"' : ""}>今日</a></li>
      <li style="--i:${secs.length + 2}"><a href="${catUrl("books")}"${active === "books" ? ' class="on"' : ""}>读书</a></li>
      <li style="--i:${secs.length + 3}"><a href="${base}/listen.html">收听</a></li>
      <li style="--i:${secs.length + 3}"><a href="${base}/tags.html"${active === "tags" ? ' class="on"' : ""}>标签</a></li>
      <li style="--i:${secs.length + 4}"><a href="${base}/archive.html"${active === "archive" ? ' class="on"' : ""}>往期</a></li>
      <li style="--i:${secs.length + 5}"><a href="${base}/about.html">关于本刊</a></li>
    </ul>
  </nav>
</div>`;
  return `<!doctype html>
<html lang="${config.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f4f1ea" media="(prefers-color-scheme: light)">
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
<link rel="stylesheet" href="${base}/fonts.css?v=3">
<link rel="stylesheet" href="${base}/style.css?v=${V.css}">
<script>
document.documentElement.classList.add("js");
// 在页面绘制前应用阅读设置(外观、字号),避免闪一下
try {
  var _t = JSON.parse(localStorage.getItem("dbs:theme") || '"auto"'), _f = JSON.parse(localStorage.getItem("dbs:fs") || "2");
  if (_t === "light" || _t === "dark") document.documentElement.setAttribute("data-theme", _t);
  document.documentElement.style.setProperty("--fs", [0.9, 0.95, 1, 1.08, 1.16][_f] || 1);
} catch (e) {}
</script>
<script src="${base}/main.js?v=${V.js}" defer></script>
</head>
<body class="${page}">
<div class="progress" aria-hidden="true"></div>
<header class="bar">
  <div class="bar-left"><button type="button" class="menu-btn" aria-label="栏目菜单" aria-controls="menu" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 7h17M3.5 12h17M3.5 17h17"/></svg></button></div>
  <a class="bar-title wordmark" href="${base}/" lang="en" aria-label="${esc(config.title)}">Daily Notes</a>
  <div class="bar-right">${page.includes("is-post") ? `<button type="button" class="bar-listen" aria-label="听书：从当前位置开始朗读"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 14v-2a8 8 0 0 1 16 0v2"/><rect x="3" y="14" width="4.5" height="6.5" rx="1.6"/><rect x="16.5" y="14" width="4.5" height="6.5" rx="1.6"/></svg></button>` : ""}<button type="button" class="bar-side right set-btn" aria-label="阅读设置" aria-expanded="false">Aa</button></div>
</header>
${menu}
${content.includes("<!--SECTIONS-->") ? `<main>\n${content.replace("<!--SECTIONS-->", sections)}\n</main>` : `${sections}\n<main>\n${content}\n</main>`}
<footer class="foot">
  <div class="foot-plate"><b class="wordmark" lang="en">Daily Notes</b><span>${esc(config.title)}</span></div>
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
  <div class="set-row set-rate-row"><div class="set-rate-head"><span class="set-label">朗读速度</span><b class="set-rate-val">1.0×</b></div><div class="set-rate-ctl"><button type="button" data-lr="-" aria-label="慢 0.1">−</button><input type="range" class="set-rate-range" min="0.5" max="5" step="0.1" value="1" aria-label="朗读速度"><button type="button" data-lr="+" aria-label="快 0.1">+</button></div></div>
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
      subtitle: meta.subtitle || "",
      date: meta.date || slug.slice(0, 10),
      book: meta.book || "",
      bookAuthor: meta.bookAuthor || "",
      bookEn: meta.bookEn || "",
      bookAuthorEn: meta.bookAuthorEn || "",
      bookYear: meta.bookYear || "",
      category: meta.category || "",
      type: meta.type || (meta.book ? "book" : "story"),
      section: (meta.type || (meta.book ? "book" : "story")) === "book" ? "读书" : meta.section || meta.category || "",
      topic: (meta.type || (meta.book ? "book" : "story")) === "book" ? meta.category || "" : meta.section || meta.category || "",
      lead: /^(true|yes|1)$/i.test(meta.lead || ""),
      order: parseFloat(meta.order) || 50,
      source: meta.source || "",
      link: meta.link || "",
      dateline: meta.dateline || "",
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
// 同一天的文章组成一期报纸;每期的小栏目数据放在 editions/日期.json
const editions = [...new Set(posts.map((p) => p.date))].sort().map((date, i) => {
  const list = posts.filter((p) => p.date === date);
  const stories = list.filter((p) => p.type === "story").sort((a, b) => (b.lead - a.lead) || (a.order - b.order) || (a.slug < b.slug ? -1 : 1));
  const book = list.find((p) => p.type === "book") || null;
  const lead = stories.find((p) => p.lead) || stories[0] || null;
  const f = path.join(root, "editions", `${date}.json`);
  const data = fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, "utf8")) : {};
  const order = [...(lead ? [lead] : []), ...stories.filter((p) => p !== lead), ...(book ? [book] : [])];
  const ed = { date, no: i + 1, stories, book, lead, data, order };
  list.forEach((p) => { p.issue = ed.no; p.edition = ed; });
  return ed;
}).reverse(); // 最新一期在前

fs.rmSync(outDir, { recursive: true, force: true });
for (const d of ["posts", "category", "editions"]) fs.mkdirSync(path.join(outDir, d), { recursive: true });
buildFonts();
if (fs.existsSync(path.join(root, "CNAME"))) fs.copyFileSync(path.join(root, "CNAME"), path.join(outDir, "CNAME"));
for (const f of ["style.css", "main.js"]) fs.copyFileSync(path.join(root, "src", f), path.join(outDir, f));

const bookName = (p) => (p.book ? `《${esc(p.book)}》` : "");

// ---------- 配图:src/img/<文件名去掉日期>.jpg,出处写在 src/img/credits.json ----------
const imgDir = path.join(root, "src", "img");
const credits = fs.existsSync(path.join(imgDir, "credits.json")) ? JSON.parse(fs.readFileSync(path.join(imgDir, "credits.json"), "utf8")) : {};
fs.mkdirSync(path.join(outDir, "img"), { recursive: true });
for (const f of fs.readdirSync(imgDir).filter((f) => /\.(jpe?g|png|webp)$/.test(f))) fs.copyFileSync(path.join(imgDir, f), path.join(outDir, "img", f));
for (const p of posts) {
  const key = p.slug.replace(/^\d{4}-\d{2}-\d{2}-/, "");
  if (fs.existsSync(path.join(imgDir, `${key}.jpg`))) p.image = { src: `${base}/img/${key}.jpg`, credit: credits[key] || null };
}
const pic = (p, cls = "pic", lazy = true) =>
  p.image ? `<div class="${cls}"><img src="${p.image.src}" alt="" width="1200" height="800"${lazy ? ' loading="lazy"' : ""} decoding="async"></div>` : "";
const creditLine = (c) => (c ? [c.artist && c.artist !== "Unknown" ? c.artist : "", c.title, c.date].filter(Boolean).map(esc).join(", ") : "");
// 栏目标签:中文名 + 英文小字,颜色按栏目轮换
const catLabel = (p) => {
  const name = p.type === "book" ? "读书" : p.section || "新知";
  const i = Math.max(0, TOPICS.findIndex((c) => c[1] === p.topic));
  const en = (CATS.find((c) => c[1] === name) || ["notes"])[0].toUpperCase();
  return `<div class="cat-label c${i}">${esc(name)}${p.type === "book" && p.topic ? ` · ${esc(p.topic)}` : ""}${en !== name.toUpperCase() ? `<i>${en}</i>` : ""}</div>`;
};
// Psyche 式卡片:大图 → 栏目标签 → 标题 → 一句话 → 时长
const card = (p, { cls = "", tag = "h3", eager = false } = {}) => `<article class="card${cls ? ` ${cls}` : ""} reveal"><a class="press" href="${url(p)}">
    ${pic(p, "pic", !eager)}
    ${catLabel(p)}
    <${tag} class="card-title">${esc(p.title)}</${tag}>
    ${p.subtitle ? `<p class="card-dek">${esc(p.subtitle)}</p>` : `<p class="card-dek">${esc(p.summary)}</p>`}
    <div class="card-meta">${p.type === "book" ? `${bookName(p)}${p.bookAuthor ? ` ${esc(p.bookAuthor)}` : ""} · ` : ""}约 ${p.minutes} 分钟<span class="read-progress" data-progress="${url(p)}"></span></div>
  </a></article>`;
// 主标题 + 副标题:front matter 没写 subtitle 时,把“主标题：说明”按第一个全角冒号拆开
for (const p of posts) {
  if (!p.subtitle && p.title.includes("：")) {
    const i = p.title.indexOf("：");
    p.subtitle = p.title.slice(i + 1).trim();
    p.title = p.title.slice(0, i).trim();
  }
}
const sub = (p, cls = "subtitle") => (p.subtitle ? `<p class="${cls}">${esc(p.subtitle)}</p>` : "");
const fullTitle = (p) => (p.subtitle ? `${p.title}：${p.subtitle}` : p.title);
const catLink = (p) => (p.section && catSlug(p.section) ? `<a href="${catUrl(catSlug(p.section))}">${esc(p.section)}</a>` : "");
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
      <div class="row-meta"><span class="num">${no(p.issue)}</span><span>${esc(cnDate(p.date, false))}</span>${p.section ? `<span class="cat">${esc(p.section)}</span>` : ""}</div>
      <div class="row-main">
        <h3>${esc(p.title)}</h3>
        ${sub(p, "subtitle sm")}
        <div class="row-book">${p.type === "book" ? `${bookName(p)}${p.bookEn ? ` <em>${esc(p.bookEn)}</em>` : ""}${p.bookAuthor ? ` · ${esc(p.bookAuthor)}` : ""}` : "新知短文"}<span>约 ${p.minutes} 分钟</span><span class="read-progress" data-progress="${url(p)}"></span></div>
        <p>${esc(p.summary)}</p>
      </div>
    </a>
  </article>`
  )
  .join("\n")}
</div>`;
}

// ---------- 每期报纸 ----------
const edUrl = (ed) => `${base}/editions/${ed.date}.html`;

// 当天要连着听的:有文章就听文章(书留给单独点开);只有一本书就听这本书
const listenItems = (ed) => (ed ? (ed.stories.length ? ed.stories : ed.book ? [ed.book] : []) : []);
function mastheadFor(ed) {
  const items = listenItems(ed), n = items.length, min = items.reduce((a, s) => a + s.minutes, 0);
  const one = n === 1 ? items[0] : null;
  const intro = one
    ? `${config.title}，${cnDate(ed.date)}。今天这一篇${one.type === "book" ? "讲一本书，" : ""}是《${one.title}》，大约 ${min} 分钟。`
    : `${config.title}，${cnDate(ed.date)}。今天这一期一共 ${n} 篇，大约 ${min} 分钟。`;
  return `<header class="masthead">
  <div class="plate">
    <h1 class="nameplate wordmark" lang="en" aria-label="${esc(config.title)} Daily Notes">Daily Notes</h1>
    <div class="plate-cn">${esc(config.title)}</div>
  </div>
  <div class="dateline">
    <span>${esc(cnDate(ed ? ed.date : new Date().toISOString().slice(0, 10)))}</span>
    <span class="greet" data-count="${n}"></span>
    <span>${n ? `今日${n === 1 ? "一" : ` ${n} `}篇 · 约 ${min} 分钟` : ""}</span>
  </div>
  ${n ? `<button type="button" class="listen-edition" data-start="${url(items[0])}" data-intro="${esc(intro)}"><span class="le-play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8.5 5.5v13l10.5-6.5z"/></svg></span><span class="le-text"><b>${one ? "听今天这一篇" : "听今天这一期"}</b><small>${one ? "" : `${n} 篇连着读 · `}约 ${min} 分钟 · 可以闭上眼睛</small></span></button>
  <a class="listen-alt" href="${listenUrl(ed)}">听书版</a>` : ""}
</header>`;
}

function frontPage(ed) {
  const { stories, book, lead, data } = ed;
  const others = stories.filter((s) => s !== lead);
  const top = lead || book;
  const leadHtml = top ? card(top, { cls: "card-lead", tag: "h2", eager: true }) : "";
  const num = data.number
    ? `<div class="fp-mod fp-num reveal"><div class="label en-label">By the Numbers</div><b>${esc(data.number.value)}</b><p>${esc(data.number.text)}</p></div>`
    : "";
  const word = data.word
    ? `<div class="fp-mod fp-word reveal"><div class="label en-label">Word of the Day</div><b>${esc(data.word.term)}</b>${data.word.en ? `<em class="en">${esc(data.word.en)}</em>` : ""}<p>${esc(data.word.text)}</p></div>`
    : "";
  const quote = data.quote
    ? `<figure class="fp-mod fp-quote reveal"><div class="label en-label">Quote</div><blockquote>${esc(data.quote.text)}</blockquote><figcaption>${esc(data.quote.by || "")}</figcaption></figure>`
    : "";
  const grid = others.length ? `<section class="cards">\n${others.map((s) => card(s)).join("\n")}\n</section>` : "";
  const bookHtml = book && book !== top
    ? `<section class="band band-book">
  <div class="band-head reveal"><h2>读书</h2><span>${esc(CAT_DESC["读书"])}</span></div>
  ${card(book, { cls: "card-lead" })}
</section>`
    : "";
  const mods = num + word + quote;
  return `${leadHtml}
${grid}
${mods ? `<section class="band band-mods">
  <div class="band-head reveal"><h2>今日小栏目</h2><span>两分钟读完</span></div>
  <div class="mods">${mods}</div>
</section>` : ""}
${bookHtml}`;
}

function editionRows(list) {
  return `<div class="list">
${list
  .map(
    (ed) => `  <article class="row reveal"><a class="press" href="${edUrl(ed)}">
    <div class="row-meta"><span class="num">${no(ed.no)}</span><span>${esc(cnDate(ed.date, false))}</span><span class="cat">${ed.order.length} 篇</span></div>
    <div class="row-main">
      <h3>${esc((ed.lead || ed.book).title)}</h3>
      ${ed.stories.length > 1 ? `<ul class="ed-heads">${ed.stories.filter((s) => s !== ed.lead).map((s) => `<li><b>${esc(s.section)}</b>${esc(s.title)}</li>`).join("")}</ul>` : ""}
      ${ed.book ? `<div class="row-book">读书 ${bookName(ed.book)}${ed.book.bookEn ? ` <em>${esc(ed.book.bookEn)}</em>` : ""}</div>` : ""}
    </div>
  </a></article>`
  )
  .join("\n")}
</div>`;
}

// 首页 = 最新一期
const latestEd = editions[0];
const recent = editions.slice(1).flatMap((ed) => ed.order).slice(0, 6);
const topicsBand = `<section class="band band-topics">
  <div class="band-head reveal"><h2>四个主题</h2><a href="${base}/archive.html">全部往期</a></div>
  <ul class="topics">
${TOPICS.map(([slug, name], i) => `    <li class="reveal"><a class="c${i}" href="${catUrl(slug)}"><b>${esc(name)}</b><span>${esc(CAT_DESC[name])}</span><small>${posts.filter((p) => p.topic === name).length} 篇</small></a></li>`).join("\n")}
  </ul>
</section>`;
fs.writeFileSync(
  path.join(outDir, "index.html"),
  layout({
    title: `${config.title} · ${config.description}`,
    content: mastheadFor(latestEd) + "<!--SECTIONS-->" + (latestEd ? frontPage(latestEd) : `<p class="empty">第一期即将出版。</p>`) +
      (recent.length ? `<section class="more"><div class="band-head reveal"><h2>最近</h2><a href="${base}/archive.html">全部往期</a></div><section class="cards">\n${recent.map((p) => card(p)).join("\n")}\n</section></section>` : "") + topicsBand,
    page: "is-home",
    active: "home",
  })
);
// 每一期的头版
for (const ed of editions) {
  fs.writeFileSync(
    path.join(outDir, "editions", `${ed.date}.html`),
    layout({ title: `${no(ed.no)} · ${cnDate(ed.date, false)} · ${config.title}`, content: mastheadFor(ed) + "<!--SECTIONS-->" + frontPage(ed), page: "is-home is-edition", path: `/editions/${ed.date}.html` })
  );
}

// ---------- 听书版:整期技能课排在一页里,给 Edge 等浏览器自带的“大声朗读”从头读到尾 ----------
// 去掉只适合看的部分(要点框、图示、翻卡、提示、旧格式的框),去掉括号里的英文
function forEar(html) {
  return html
    .replace(/<div class="keys">[\s\S]*?<\/ul>\s*<\/div>/g, "")
    .replace(/<div class="(?:brief|howto)">[\s\S]*?<\/[ou]l>\s*<\/div>/g, "")
    .replace(/<figure[\s\S]*?<\/figure>/g, "")
    .replace(/<div class="flips">[\s\S]*?<\/div>/g, "")
    .replace(/<p class="(?:hint|takeaway)">[\s\S]*?<\/p>/g, "")
    .replace(/<(div|section)[^>]*class="[^"]*(?:compound|tracker|clipjar|rule72|loop|drill|ba)\b[^"]*"[\s\S]*?<\/\1>/g, "")
    .replace(/\s*（[\x00-\x7F·‘’“”—–…]*[A-Za-z][\x00-\x7F·‘’“”—–…]*）/g, "")
    .replace(/<button[\s\S]*?<\/button>/g, "");
}
for (const ed of editions) {
  const items = listenItems(ed);
  if (!items.length) continue;
  const min = items.reduce((a, s) => a + s.minutes, 0);
  const body = items.map((s, i) => `<article class="post listen-piece">
  <header class="post-head"><p class="lp-no">${items.length > 1 ? `第${"一二三四五六七八九十"[i] || i + 1}篇 · ` : ""}${esc(s.type === "book" ? `读书 · ${s.book ? `《${s.book}》` : ""}` : s.section || "新知")}</p><h1>${esc(s.title)}</h1>${s.subtitle ? `<p class="subtitle">${esc(s.subtitle)}。</p>` : ""}</header>
  <div class="prose nodrop">${forEar(s.html)}</div>
</article>`).join("\n");
  const content = `<div class="post-layout listen-book">
<header class="lp-head"><h1>${esc(config.title)}听书版</h1><p>${esc(cnDate(ed.date))}。${items.length > 1 ? `今天一共 ${items.length} 篇，` : ""}大约 ${min} 分钟。</p></header>
${body}
<p class="lp-end">${items.length > 1 ? `今天的 ${items.length} 篇` : "今天这一篇"}听完了。</p>
</div>`;
  const listenPage = layout({ title: `听书版 · ${cnDate(ed.date, false)} · ${config.title}`, content, page: "is-inner is-listen", path: `/editions/${ed.date}-listen.html` });
  fs.writeFileSync(path.join(outDir, "editions", `${ed.date}-listen.html`), listenPage);
  if (ed === editions[0]) fs.writeFileSync(path.join(outDir, "listen.html"), listenPage); // 菜单里的“收听”:永远是最新一天
}

// ---------- 标签页 ----------
fs.mkdirSync(path.join(outDir, "tags"), { recursive: true });
const tagCount = (t) => posts.filter((p) => p.tags.includes(t)).length;
const usedTags = [...TAGS, ...new Set(posts.flatMap((p) => p.tags).filter((t) => !TAGS.includes(t)))].filter((t) => tagCount(t));

// ---------- 往期 & 栏目页 ----------
function indexPage(file, heading, sub, inner, active, intro = "") {
  const content = `<header class="page-head reveal"><div class="kicker">${esc(sub)}</div><h1>${esc(heading)}</h1>${intro ? `<p class="page-intro">${esc(intro)}</p>` : ""}</header>\n${inner}`;
  fs.writeFileSync(path.join(outDir, file), layout({ title: `${heading} · ${config.title}`, content, page: "is-inner", active }));
}
for (const t of usedTags) {
  const list = posts.filter((p) => p.tags.includes(t));
  indexPage(`tags/${t}.html`, t, `标签 · ${list.length} 篇`, `<section class="cards cards-list">${list.map((p) => card(p)).join("\n")}</section>`, "tags");
}
indexPage("tags.html", "标签", `${usedTags.length} 个标签`, `<ul class="tag-index">${usedTags.map((t) => `<li><a href="${tagUrl(t)}">${esc(t)}<span>（${tagCount(t)}）</span></a></li>`).join("")}</ul>`, "tags");
indexPage("archive.html", "往期", `共 ${editions.length} 期`, editionRows(editions), "archive");
for (const [slug, name] of CATS) {
  const list = slug === "books" ? posts.filter((p) => p.type === "book") : posts.filter((p) => p.topic === name);
  indexPage(`category/${slug}.html`, name, `${CAT_DESC[name]} · ${list.length} 篇`, list.length ? `<section class="cards cards-list">${list.map((p) => card(p)).join("\n")}</section>` : `<p class="empty">这个主题还没有文章，敬请期待。</p>`, slug, CAT_INTRO[name]);
}

// ---------- 文章页 ----------
// 文章开头(参照 Psyche):方框栏目签 → 大标题 → 大副标题 → 细线夹着的导语 → 日期 → 方形按钮 → 圆形播放键
const actionsHtml = (p) => `<div class="post-actions">
      <button type="button" class="act act-share"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 2.5v10M6.5 6 10 2.5 13.5 6M5.5 9H4.5v8.5h11V9h-1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>分享</button>
    </div>`;
// 文章里的播放器(学 Psyche):点“听这篇文章”后原地展开成播放器,滚动时停在顶栏下面
const ICON_BACK = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M9 9.5A9.5 9.5 0 1 1 6.5 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M9 4.5v5h5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><text x="16" y="20.5" text-anchor="middle">15</text></svg>`;
const ICON_FWD = `<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M23 9.5A9.5 9.5 0 1 0 25.5 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M23 4.5v5h-5" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><text x="16" y="20.5" text-anchor="middle">15</text></svg>`;
const playerHtml = (p) => `<div class="lp">
  <button type="button" class="listen-row act-listen"><span class="play" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8.5 5.5v13l10.5-6.5z"/></svg></span><span class="listen-text"><b>听这篇文章</b><small>约 ${p.minutes} 分钟</small></span></button>
  <div class="lp-ctl">
    <div class="lp-row">
      <button type="button" class="lp-back" aria-label="后退 15 秒">${ICON_BACK}</button>
      <button type="button" class="lp-toggle" aria-label="暂停"><svg class="i-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13M16 5.5v13"/></svg><svg class="i-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5v13l10.5-6.5z"/></svg></button>
      <button type="button" class="lp-fwd" aria-label="前进 15 秒">${ICON_FWD}</button>
      <span class="lp-sp"></span>
      <button type="button" class="lp-rate" aria-label="朗读速度">1.0×</button>
    </div>
    <input type="range" class="lp-seek" min="0" max="1000" step="1" value="0" aria-label="朗读进度">
    <div class="lp-time"><span class="lp-el">0:00</span><span class="lp-re"></span></div>
  </div>
</div>`;
posts.forEach((p) => {
  const ed = p.edition, seq = ed.order, k = seq.indexOf(p), next = seq[k + 1];
  const nav = `<nav class="next-read">
  ${next ? `<a class="press next-card" href="${url(next)}"><small>本期下一篇 · ${esc(next.type === "book" ? "读书" : next.section)}</small><span>${esc(next.title)}</span></a>` : `<p class="next-end">本期读完了。明天清晨见。</p>`}
  <a class="back-front" href="${ed === editions[0] ? `${base}/` : edUrl(ed)}">回到 ${no(ed.no)} 头版</a>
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
  const isBook = p.type === "book";
  const points = isBook ? pointsList(p) : "";
  const content = `<div class="post-layout${hasToc ? " has-toc" : ""}">
<article class="post${isBook ? " is-book" : " is-story"}">
  <header class="post-head">
    ${p.image ? `<figure class="hero">${pic(p, "pic", false)}${p.image.credit ? `<figcaption>${creditLine(p.image.credit)}<span>图片：<a href="${esc(p.image.credit.url)}" target="_blank" rel="noopener">大都会艺术博物馆</a> · 公有领域</span></figcaption>` : ""}</figure>` : ""}
    <div class="tag">${isBook ? `<a href="${catUrl("books")}">读书</a>` : catLink(p) || "新知"}<span class="num">${no(p.issue)}</span></div>
    <h1>${esc(p.title)}</h1>
    ${sub(p)}
    <div class="byline"><p>${esc(p.summary)}</p></div>
    <p class="post-meta">${isBook ? `${bookName(p)}${p.bookAuthor ? ` ${esc(p.bookAuthor)} 著` : ""} · ` : ""}${esc(cnDate(p.date, false))} · 日知录编辑部</p>
    ${actionsHtml(p)}
  </header>
  ${playerHtml(p)}
  <div class="prose">${p.html}</div>
  ${p.source ? `<p class="source"><b>参考</b>${esc(p.source)}${/^https?:\/\//.test(p.link) ? ` <a class="src-link" href="${esc(p.link)}" target="_blank" rel="noopener">原文 ↗</a>` : ""}</p>` : ""}
  ${p.tags.length ? `<p class="post-tags">${p.tags.map((t) => `<a href="${tagUrl(t)}">${esc(t)}</a>`).join("")}</p>` : ""}
  <div class="endmark">— 完 —</div>
</article>
${tocHtml}
</div>
${nav}`;
  fs.writeFileSync(
    path.join(outDir, "posts", `${p.slug}.html`),
    layout({ title: `${fullTitle(p)} · ${config.title}`, content, desc: p.summary, path: `/posts/${p.slug}.html`, page: "is-inner is-post", active: p.type === "book" ? "books" : catSlug(p.topic) || "" })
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
    start_url: `${base}/`, scope: `${base}/`, display: "browser", background_color: "#f4f1ea", theme_color: "#f4f1ea",
    icons: [192, 512].map((n) => ({ src: `${base}/icons/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose: "any" })),
  }, null, 2)
);
const pages = [`${base}/`, `${base}/archive.html`, `${base}/about.html`, ...editions.map(edUrl), ...posts.map(url)];
const assets = [`${base}/style.css?v=${V.css}`, `${base}/main.js?v=${V.js}`, `${base}/fonts.css?v=3`, `${base}/icons/icon-192.png`];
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
    (p) => `<item><title>${esc(fullTitle(p))}</title><link>${siteUrl}${url(p)}</link><guid>${siteUrl}${url(p)}</guid><pubDate>${new Date(p.date).toUTCString()}</pubDate><description>${esc(p.summary)}</description></item>`
  )
  .join("\n");
fs.writeFileSync(
  path.join(outDir, "feed.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${esc(config.title)}</title><link>${siteUrl}${base}/</link><description>${esc(config.description)}</description>\n${items}\n</channel></rss>\n`
);

console.log(`构建完成:${posts.length} 篇文章 -> dist/`);
