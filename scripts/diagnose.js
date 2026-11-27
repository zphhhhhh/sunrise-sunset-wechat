'use strict';

/**
 * 主动诊断：打开公众号后台首页，dump 页面结构。
 * 若登录态有效，再尝试进入编辑器并 dump 编辑器结构。
 * 把 output/diagnostics/diagnose-*.json 和 .png 发给开发者即可精确定位选择器。
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const config = require('../config');
const { dumpDiagnosis, openEditor, publish } = require('../src/publisher/browser');

(async () => {
  const profileDir = path.join(config.ROOT, 'state', 'chrome-profile');
  if (!fs.existsSync(profileDir)) {
    console.error('未找到浏览器登录态，请先运行 `npm start` 扫码登录（或直接 `npm run login`）');
    process.exit(1);
  }

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: false, // 诊断时用有界面，方便你看清页面
    viewport: { width: 1440, height: 900 },
  });
  try {
    const page = await context.newPage();
    console.log('[diagnose] 打开后台首页 ...');
    await page.goto('https://mp.weixin.qq.com/cgi-bin/home', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await dumpDiagnosis(page, 'home');

    console.log('[diagnose] 尝试进入编辑器 ...');
    try {
      const editor = await openEditor(page, context);
      await dumpDiagnosis(editor, 'editor');
      console.log('[diagnose] 完成。请把 output/diagnostics/diagnose-home.json、diagnose-editor.json 和对应 png 发给开发者。');
    } catch (e) {
      console.warn('[diagnose] 进入编辑器失败:', e.message);
      console.log('[diagnose] 请把 output/diagnostics/diagnose-*.json 和 .png 发给开发者。');
    }
  } finally {
    await context.close();
  }
})().catch((e) => {
  console.error('诊断失败:', e);
  process.exit(1);
});
