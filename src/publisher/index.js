'use strict';

/** 发布器工厂：按 config.publisher.type 选择实现。 */

const config = require('../../config');
const browser = require('./browser');
const official = require('./official');

async function dispatch(article, coverPath, session) {
  const type = config.publisher.type;
  if (type === 'browser') return browser.publish(article, coverPath, session);
  if (type === 'official') return official.publish(article, coverPath);
  if (type === 'none') {
    console.log('[publisher] 模式为 none，跳过发布。内容已保存在 output/ 目录。');
    return { ok: true, mode: 'none', note: '未发布' };
  }
  throw new Error(`未知的发布器类型: ${type}`);
}

module.exports = { dispatch };
