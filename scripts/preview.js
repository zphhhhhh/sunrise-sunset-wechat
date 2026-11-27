'use strict';

/** 本地预览：抓数据 -> 生成图文 + 封面，写到 preview/，不发布。 */

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { getDailySolar } = require('../src/fetcher');
const { buildArticle } = require('../src/content');
const { renderCover } = require('../src/cover');

// 预览产物只写入 preview/，与正式产物 output/ 分开
const OUT_DIR = process.env.PREVIEW_DIR || config.paths.preview;

(async () => {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const data = await getDailySolar({ noCache: process.env.PREVIEW_NO_CACHE === 'true' });
  const article = buildArticle(data);
  const dateTag = data.today.date;

  const htmlPath = path.join(OUT_DIR, `article-${dateTag}.html`);
  fs.writeFileSync(
    htmlPath,
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${article.title}</title></head>` +
      `<body style="max-width:600px;margin:40px auto;padding:0 16px;">${article.html}</body></html>`
  );
  fs.writeFileSync(path.join(OUT_DIR, `article-${dateTag}.json`), JSON.stringify(article, null, 2));

  const coverPath = await renderCover(article, dateTag, OUT_DIR);

  console.log('\n========== 预览生成完成 ==========');
  console.log('标题:', article.title);
  console.log('摘要:', article.digest);
  console.log('正文:', htmlPath);
  console.log('封面:', coverPath);
  console.log('数据源:', data.source);
  console.log('==================================\n');
})().catch((e) => {
  console.error('预览失败:', e);
  process.exit(1);
});
