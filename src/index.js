'use strict';

/**
 * 主入口（手动触发模式）。
 *
 * 每次执行 `npm start` 跑一次：
 *   建立会话（需要扫码）-> 抓取数据 -> 生成图文/封面 -> 填入后台并保存草稿
 *   -> 关闭浏览器并退出。
 *
 * 因微信风控会踢掉关闭后的 session，下一次执行需要重新扫码。
 */

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { getDailySolar } = require('./fetcher');
const { buildArticle } = require('./content');
const { renderCover } = require('./cover');
const publisher = require('./publisher');
const { createSession } = require('./browser-session');

async function runOnce(session) {
  console.log(`\n[${new Date().toLocaleString('zh-CN')}] 开始生成 ${config.city.name} 日出日落日报 ...`);
  try {
    fs.mkdirSync(config.paths.output, { recursive: true });
    const data = await getDailySolar();
    const article = buildArticle(data);
    const dateTag = data.today.date;

    fs.writeFileSync(path.join(config.paths.output, `article-${dateTag}.html`), article.html);
    const coverPath = await renderCover(article, dateTag);
    const result = await publisher.dispatch(article, coverPath, session);
    console.log('[main] 执行结果:', JSON.stringify(result));
    return result;
  } catch (e) {
    console.error('[main] 执行失败:', e.message);
    throw e;
  }
}

async function start() {
  console.log('=== 日出日落日报：生成一次 ===');
  let session = null;
  try {
    if (config.publisher.type === 'browser') {
      session = await createSession({ waitMinutes: 5 });
    }
    const result = await runOnce(session);
    console.log(result && result.ok ? '\n✅ 执行完成。' : '\n⚠️ 执行结束，请查看上面的提示。');
    return result;
  } finally {
    // 跑完即关闭浏览器并退出（下次执行需重新扫码）
    if (session && session.context) {
      await session.context.close().catch(() => {});
      console.log('[main] 浏览器已关闭。');
    }
  }
}

if (require.main === module) {
  start().catch((e) => { console.error('执行失败:', e.message); process.exit(1); });
}

module.exports = { runOnce, start };
