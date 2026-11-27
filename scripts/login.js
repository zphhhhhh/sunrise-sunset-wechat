'use strict';

/**
 * 扫码登录：弹出浏览器，用微信扫码登录公众号后台。
 * 登录态保存在持久化 profile（state/chrome-profile），诊断脚本会复用它。
 * 微信风控下每次 npm start 仍需重新扫码；本脚本主要用于诊断和排查。
 * 会严格校验登录是否真的成功（页面正文出现后台内容），避免保存无效状态。
 */

const { chromium } = require('playwright');
const path = require('path');
const config = require('../config');

const profileDir = path.join(config.ROOT, 'state', 'chrome-profile');

(async () => {
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  console.log('正在打开公众号后台，请用微信扫码登录 ...');
  await page.goto('https://mp.weixin.qq.com/', { waitUntil: 'domcontentloaded' });

  console.log('等待登录成功（最多 4 分钟）...');
  let loggedIn = false;
  const deadline = Date.now() + 4 * 60 * 1000;

  while (Date.now() < deadline) {
    try {
      const text = await page.evaluate(() => document.body.innerText || '');
      const url = page.url();
      const expired = /登录超时|请重新登录|登录过期/.test(text);
      const inBackend = url.includes('/cgi-bin/home') && !expired &&
        /新的创作|内容与互动|草稿箱|素材库/.test(text);
      if (inBackend) { loggedIn = true; break; }
    } catch (_) {}
    await page.waitForTimeout(1500);
  }

  if (!loggedIn) {
    console.error('\n❌ 没有检测到登录成功。可能原因：');
    console.error('   - 没有扫码，或扫码后没在手机上点「确认登录」');
    console.error('   - 扫码超时（二维码过期请刷新页面重试）');
    console.error('请把当前浏览器页面截图发给我，我们排查。');
    await context.close();
    process.exit(1);
  }

  await page.waitForTimeout(2000);
  await context.storageState({ path: config.publisher.stateFile });
  console.log('\n✅ 登录成功，登录态已保存。现在可以运行 `npm start` 生成并发布日报了。');
  await context.close();
})().catch((e) => {
  console.error('登录失败:', e.message);
  process.exit(1);
});
