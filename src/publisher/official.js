'use strict';

/**
 * 官方 API 发布器（企业认证号专用）。
 *
 * 流程：获取 access_token -> 上传封面为永久素材 -> 新建草稿 -> 发布（freepublish）。
 * 前置条件：企业认证订阅号/服务号、AppID/AppSecret、服务器 IP 加入白名单。
 *
 * 说明：个人主体订阅号没有这些接口权限，请用 browser 发布器。
 */

const fs = require('fs');
const path = require('path');
const config = require('../../config');

const API_BASE = 'https://api.weixin.qq.com/cgi-bin';

async function getAccessToken() {
  // 优先读本地缓存（2 小时有效，微信 token 有效期 7200s）
  try {
    const cached = JSON.parse(fs.readFileSync(config.wechat.tokenCacheFile, 'utf8'));
    if (cached.expiresAt > Date.now() + 5 * 60 * 1000) return cached.token;
  } catch (_) {}

  const { appId, appSecret } = config.wechat;
  if (!appId || !appSecret) throw new Error('官方 API 需要 WECHAT_APP_ID 和 WECHAT_APP_SECRET 环境变量');

  const url = `${API_BASE}/token?grant_type=client_credential&appid=${appId}&secret=${appSecret}`;
  const res = await fetch(url);
  const data = await res.json();
  if (data.access_token) {
    fs.mkdirSync(path.dirname(config.wechat.tokenCacheFile), { recursive: true });
    fs.writeFileSync(
      config.wechat.tokenCacheFile,
      JSON.stringify({ token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 })
    );
    return data.access_token;
  }
  throw new Error(`获取 access_token 失败: ${JSON.stringify(data)}`);
}

async function apiPost(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  return res.json();
}

async function uploadCover(token, coverPath) {
  // 用 multipart 上传永久图文素材
  const FormData = global.FormData; // Node 18+ 内置
  const form = new FormData();
  const buffer = fs.readFileSync(coverPath);
  form.append('media', new Blob([buffer], { type: 'image/png' }), path.basename(coverPath));
  const res = await fetch(`${API_BASE}/material/add_material?access_token=${token}&type=image`, {
    method: 'POST',
    body: form,
  });
  const data = await res.json();
  if (!data.media_id) throw new Error(`上传封面失败: ${JSON.stringify(data)}`);
  return data.media_id;
}

/**
 * @param {object} article buildArticle 的返回
 * @param {string} coverPath 封面 PNG 路径
 */
async function publish(article, coverPath) {
  const token = await getAccessToken();
  console.log('[official] 上传封面素材...');
  const thumbMediaId = await uploadCover(token, coverPath);

  console.log('[official] 新建草稿...');
  const draft = await apiPost(`${API_BASE}/draft/add?access_token=${token}`, {
    articles: [
      {
        article_type: 'news',
        title: article.title,
        author: article.author,
        digest: article.digest,
        content: article.html,
        thumb_media_id: thumbMediaId,
        show_cover_pic: 1,
        need_open_comment: 0,
      },
    ],
  });
  if (draft.errcode) throw new Error(`新建草稿失败: ${JSON.stringify(draft)}`);

  console.log('[official] 提交发布...');
  const result = await apiPost(`${API_BASE}/freepublish/submit?access_token=${token}`, {
    media_id: draft.media_id,
  });
  if (result.errcode && result.errcode !== 0) throw new Error(`发布失败: ${JSON.stringify(result)}`);
  console.log('[official] 已提交发布，publish_id =', result.publish_id);
  return { ok: true, mode: 'official', publishId: result.publish_id };
}

module.exports = { publish };
