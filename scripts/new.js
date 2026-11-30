// 新建文章:npm run new -- "文章标题"
const fs = require("fs");
const path = require("path");
const title = process.argv.slice(2).join(" ") || "新文章";
const date = new Date().toISOString().slice(0, 10);
const slug = `${date}-${title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "")}`;
const file = path.join(__dirname, "..", "posts", `${slug}.md`);
if (fs.existsSync(file)) { console.error("已存在:", file); process.exit(1); }
fs.writeFileSync(file, `---\ntitle: ${title}\ndate: ${date}\ntags: []\nsummary: \n---\n\n在这里写正文。\n`);
console.log("已创建:", path.relative(process.cwd(), file));
