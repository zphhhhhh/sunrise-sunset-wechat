'use strict';

/**
 * 全局配置。
 * 城市、发文时间、发布渠道都在这里改，不需要动业务代码。
 */

const path = require('path');

const ROOT = path.resolve(__dirname);

module.exports = {
  ROOT,

  // ---------- 城市：石家庄 ----------
  city: {
    name: '石家庄',
    lat: 38.0428,
    lng: 114.5149,
    timezone: 'Asia/Shanghai', // API 返回自动按坐标的本地时区，这里用于格式化展示
  },

  // ---------- 定时（已停用；当前为手动执行模式，保留仅供将来需要时恢复）----------
  scheduler: {
    // 每天 09:00（北京时间）执行一次；cron 用服务器本地时区，部署时请把服务器设为 Asia/Shanghai
    // 格式：秒 分 时 日 月 周
    cron: '0 0 9 * * *',
    timezone: 'Asia/Shanghai',
    // 是否启动即执行一次（调试用，生产建议 false）
    runOnStart: false,
  },

  // ---------- 发布渠道 ----------
  // 'browser'  : 浏览器自动化接管公众号后台（个人订阅号可用，主线）
  // 'official' : 官方 API 群发（需企业认证号 + AppID/AppSecret + IP 白名单）
  // 'none'     : 只生成内容不发布（本地预览 / 手动发）
  publisher: {
    type: process.env.PUBLISHER_TYPE || 'browser',
    headless: process.env.HEADLESS !== 'false', // 首次登录需设为 false 弹出浏览器扫码
    stateFile: path.join(ROOT, 'state', 'auth-state.json'),
    // 浏览器自动化：是否直接用「定时群发」设定次日 09:00（true）
    // 注意：公众号后台定时群发最多提前 7 天，且个人号也支持
    useSchedulePublish: true,
    scheduleDelayMinutes: 0, // 相对运行时刻的延迟；0 表示设定为当天 09:00 之外的最近整点
  },

  // ---------- 官方 API 凭据（企业认证号才需要）----------
  wechat: {
    appId: process.env.WECHAT_APP_ID || '',
    appSecret: process.env.WECHAT_APP_SECRET || '',
    tokenCacheFile: path.join(ROOT, 'state', 'access-token.json'),
  },

  // ---------- 数据源 ----------
  api: {
    // v2：默认返回坐标当地时区 ISO8601，含 golden_hour/blue_hour，免 Key
    primary: 'https://api.sunrise-sunset.org/v2',
    // 备用：Open-Meteo，同样免 Key
    fallback: 'https://api.open-meteo.com/v1/forecast',
    timeoutMs: 15000,
    retries: 2,
  },

  // ---------- 文件路径 ----------
  // 所有生成物按用途分目录，修改这里即可整体迁移
  paths: {
    output: path.join(ROOT, 'output'),                       // 正式产物：article-*.html / cover-*.png / article-*.json
    preview: path.join(ROOT, 'preview'),                     // 本地预览产物（npm run preview / watch）
    diagnostics: path.join(ROOT, 'output', 'diagnostics'),   // 排障截图与页面结构 dump
    assets: path.join(ROOT, 'assets', 'images'),             // 图片素材
    state: path.join(ROOT, 'state'),                         // 登录态 / 数据缓存（不入库）
    logs: path.join(ROOT, 'logs'),                           // 运行日志
  },

  // ---------- 内容 ----------
  content: {
    // 当天日落 + 次日日落的展示切换：日报固定「当天日落 + 次日日出」
    author: '日出日落日报',
    // 文末署名/数据出处（sunrise-sunset.org 要求署名）
    attribution: '数据来源：sunrise-sunset.org',
  },
};
