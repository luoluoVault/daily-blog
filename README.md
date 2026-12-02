# 每日博客

基于 Node + Markdown 的静态博客。

```bash
npm install
npm run new -- "文章标题"   # 新建文章到 posts/
npm run dev                  # 构建并在 http://localhost:3000 预览
npm run build                # 输出到 dist/
```

- 文章:`posts/YYYY-MM-DD-slug.md`,头部 front matter 支持 `title / date / tags / summary / draft`(draft: true 不发布)
- 配图:`src/img/<文章文件名去掉日期>.jpg`(3:2,建议 1200×800),出处写进 `src/img/credits.json`;没有图的文章照常显示
- 站点设置:`site.config.json`;关于页:`about.md`;样式:`src/style.css`
- 部署:推送到 `main` 后,GitHub Actions 自动发布到 GitHub Pages(需在仓库 Settings → Pages 中选择 "GitHub Actions")
