'use strict';

/**
 * 浏览器会话管理：常驻一个浏览器实例，避免微信风控把「关闭后重开」的 session 踢下线。
 *
 * daemon 模式启动时打开浏览器 -> 检测登录 -> 保持进程常驻 -> 每天在同一会话里发布。
 */

const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const config = require('../config');

const profileDir = path.join(config.ROOT, 'state', 'chrome-profile');

/** 页面是否处于已登录的后台 */
async function isLoggedIn(page) {
  try {
    const text = await page.evaluate(() => document.body.innerText || '');
    const expired = /登录超时|请重新登录|登录过期|扫码登录/.test(text);
    return page.url().includes('/cgi-bin/home') && !expired &&
      /新的创作|内容与互动|草稿箱|素材库/.test(text);
  } catch (_) {
    return false;
  }
}

/**
 * 建立并保持浏览器会话。若未登录，等待用户扫码（循环检测）。
 * @param {object} opts
 * @param {number} opts.waitMinutes 等待扫码的最长分钟数（默认 5）
 * @returns {Promise<{context, page}>}
 */
async function createSession(opts = {}) {
  const waitMs = (opts.waitMinutes || 5) * 60 * 1000;

  // 微信风控：必须用有界面浏览器，保持常驻；无头模式 session 更容易失效
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    viewport: { width: 1440, height: 900 },
  });
  const page = context.pages()[0] || (await context.newPage());

  await page.goto('https://mp.weixin.qq.com/cgi-bin/home', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2000);

  if (await isLoggedIn(page)) {
    console.log('[session] 检测到已登录，会话就绪。');
    return { context, page };
  }

  console.log('\n[session] 未登录或登录已失效，请在弹出的浏览器窗口中扫码登录 ...');
  console.log('[session] （扫码后请在手机上点「确认登录」）');
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await page.waitForTimeout(2000);
    if (await isLoggedIn(page)) {
      console.log('\n[session] ✅ 登录成功，会话就绪。浏览器请保持打开，不要关闭。');
      await context.storageState({ path: config.publisher.stateFile });
      return { context, page };
    }
  }

  await context.close();
  throw new Error('等待扫码登录超时');
}

module.exports = { createSession, isLoggedIn };
