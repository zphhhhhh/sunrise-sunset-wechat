'use strict';

/**
 * 封面图生成：用 Playwright 把 HTML 截图为 PNG（900x383，公众号封面推荐 2.35:1）。
 * 复用已装的 playwright，不引入额外图像库。
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const config = require('../config');

async function renderCover(article, dateTag, outDir = config.paths.output) {
  const outPath = path.join(outDir, `cover-${dateTag}.png`);
  fs.mkdirSync(outDir, { recursive: true });

  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 900, height: 383 }, deviceScaleFactor: 2 });
    await page.setContent(article.coverHtml, { waitUntil: 'domcontentloaded' });
    await page.locator('#cover').screenshot({ path: outPath });
    console.log('[cover] 封面已生成:', outPath);
    return outPath;
  } finally {
    await browser.close();
  }
}

module.exports = { renderCover };
