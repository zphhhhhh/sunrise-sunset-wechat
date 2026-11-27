'use strict';

/**
 * 图文内容生成：标题 + 摘要 + 正文 HTML。
 *
 * 版式：暖色杂志感 —— 米白底、深褐字、焦糖色点缀，刊头 + 编号栏目 + 大字号时刻。
 *
 * 公众号新版编辑器底层是 ProseMirror，有标签/CSS 白名单：
 *  - 不认 div（连背景样式整段吞掉）→ 全部用 section
 *  - 不支持 linear-gradient / flex / box-shadow / transform → 用实色 + table 布局
 *  - 只认内联 style，font-weight 用 bold 更稳
 * 生成后还要经过剪贴板富文本粘贴注入（见 publisher/browser.js）才能保住样式。
 */

const fs = require('fs');
const path = require('path');
const config = require('../config');
const theme = require('../theme');
const { weatherText, beaufort, windDirText } = require('./fetcher');

// 不推荐骑行时的卡片背景图。内嵌为 data URI，避免公众号编辑器丢弃本地路径。
const CYCLING_BG = (() => {
  const file = path.join(config.paths.assets, 'tuixing.jpg');
  try {
    return `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;
  } catch (_) {
    console.warn('[content] 未找到骑行背景图:', file);
    return '';
  }
})();

const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

/** 把 ISO8601 时间格式化为 "HH:MM"，按城市时区 */
function fmtTime(iso, withSecond = false) {
  if (!iso) return '--:--';
  const opts = {
    timeZone: config.city.timezone,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  if (withSecond) opts.second = '2-digit';
  return new Intl.DateTimeFormat('zh-CN', opts).format(new Date(iso));
}

/** 日期格式化 "11月25日 周三" */
function fmtDate(dateStr) {
  // 用 UTC 正午解析纯日期，避免时区把星期算偏一天
  const d = new Date(dateStr + 'T12:00:00Z');
  const md = new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(d);
  return `${md} ${WEEKDAYS[d.getUTCDay()]}`;
}

/** 秒数 -> "9小时52分" */
function fmtDuration(seconds) {
  if (!seconds) return '—';
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h ? `${h}小时${m}分` : `${m}分钟`;
}

/** 月相中英对照 */
const MOON_ZH = {
  'New Moon': '新月',
  'Waxing Crescent': '娥眉月',
  'First Quarter': '上弦月',
  'Waxing Gibbous': '盈凸月',
  'Full Moon': '满月',
  'Waning Gibbous': '亏凸月',
  'Last Quarter': '下弦月',
  'Waning Crescent': '残月',
};

/** WMO 天气码：是否降雨（毛毛雨/雨/阵雨/雷阵雨） */
function isRainy(code) {
  if (code == null) return false;
  const c = Number(code);
  return (c >= 51 && c <= 57) || (c >= 61 && c <= 67) || (c >= 80 && c <= 82) || c >= 95;
}

/**
 * 骑行指数：风力 > 2 级或有雨 => 不推荐骑行。
 * @param {object} weather { weatherCode, windSpeed, ... }
 */
function cyclingAdvice(weather) {
  weather = weather || {};
  const level = beaufort(weather.windSpeed);
  const rainy = isRainy(weather.weatherCode);
  const reasons = [];
  if (level != null && level > 2) reasons.push(`风力 ${level} 级`);
  if (rainy) reasons.push('有雨');
  if (reasons.length) return { label: '推也是一种智慧', reason: reasons.join(' · ') };
  if (level == null && weather.weatherCode == null) return { label: '—', reason: '数据不足，暂不评估' };
  return { label: '适宜骑行', reason: level != null ? `风力 ${level} 级 · 暂无降雨` : '暂无降雨' };
}

/** 根据日落时间选一句文案 */
function poeticLine(sunsetTime) {
  const hour = parseInt(sunsetTime.split(':')[0], 10);
  if (hour <= 17) return '白昼一寸寸短下去，把脚步也放慢一些。';
  if (hour >= 19) return '夕阳迟迟不肯退场，替白天多留了一会儿。';
  return '太阳按时落下，明天也按时升起。';
}

/** 栏目标题：编号 + 细线，杂志目录感 */
function sectionTitle(no, label) {
  const t = theme;
  return `<section style="margin:0 24px 14px;border-bottom:1px solid ${t.hairline};padding-bottom:8px;"><p style="margin:0;font-size:13px;letter-spacing:2px;color:${t.accent};"><span style="color:${t.accentGold};">${no}</span> / ${label}</p></section>`;
}

/**
 * 生成完整图文。
 * @param {object} data getDailySolar 返回的数据
 * @returns {object} { title, digest, author, html, coverHtml, times }
 */
function buildArticle(data) {
  const { today, tomorrow, city } = data;
  const sunset = fmtTime(today.sunset);
  const sunrise = fmtTime(tomorrow.sunrise);
  const todayDate = fmtDate(today.date);
  const tomorrowDate = fmtDate(tomorrow.date);
  const issueNo = today.date.slice(5).replace('-', '.');

  const title = `${city.name} · 今日日落 ${sunset}｜明日日出 ${sunrise}`;

  const golden = today.goldenHour && today.goldenHour.evening
    ? `${fmtTime(today.goldenHour.evening.begin)} – ${fmtTime(today.goldenHour.evening.end)}`
    : '—';
  const blue = today.blueHour && today.blueHour.evening
    ? `${fmtTime(today.blueHour.evening.begin)} – ${fmtTime(today.blueHour.evening.end)}`
    : '—';
  const moonPhase = MOON_ZH[today.moonPhase] || today.moonPhase || '—';
  const illumination = today.moonIllumination != null ? `${Number(today.moonIllumination).toFixed(0)}%` : '—';

  // 天气/风级（缺数据时全部降级为 —）
  const w = data.weather || {};
  const wt = w.today || {};
  const wTomorrow = w.tomorrow || {};
  const cur = w.current || {};
  const wDesc = weatherText(wt.weatherCode);
  const wDescTomorrow = weatherText(wTomorrow.weatherCode);
  const temp = (v) => (v == null ? '—' : `${Math.round(Number(v))}°`);
  const windLevel = (v) => (v == null ? '—' : `${beaufort(v)} 级`);
  const windText = (v, dir) => (v == null ? '—' : `${Math.round(Number(v))} km/h · ${windDirText(dir)}`);
  const precipText = (v) => (v == null ? '—' : `${Math.round(Number(v))}%`);
  const weatherLine = wt.weatherCode != null
    ? `天气${wDesc.label}，${temp(wt.tempMax)}/${temp(wt.tempMin)}，风力${beaufort(wt.windSpeed) == null ? '—' : beaufort(wt.windSpeed) + '级'}。`
    : '';
  const currentLine = cur.temp != null
    ? `<p style="margin:12px 0 0;font-size:12px;color:${theme.inkFaint};text-align:center;">实时 ${temp(cur.temp)} · ${weatherText(cur.weatherCode).label} · 风 ${windLevel(cur.windSpeed)} · 湿度 ${cur.humidity == null ? '—' : Math.round(Number(cur.humidity)) + '%'}</p>`
    : '';
  const digest = `${todayDate} 日落 ${sunset}，${tomorrowDate} 日出 ${sunrise}。${weatherLine}白昼 ${fmtDuration(today.dayLength)}。`;

  const row = (label, value, shade) => {
    const bg = shade ? `background:${theme.rowShade};` : '';
    return `<tr><td style="padding:11px 4px;border-bottom:1px solid ${theme.hairline};color:${theme.inkMuted};${bg}">${label}</td>` +
      `<td style="padding:11px 4px;border-bottom:1px solid ${theme.hairline};text-align:right;font-weight:bold;color:${theme.ink};${bg}">${value}</td></tr>`;
  };

  /** 骑行卡片：不推荐骑行时图片排在文字上方，文字区白底黑字 */
  const cycleCell = (title, weather, color) => {
    const advice = cyclingAdvice(weather);
    const notRecommended = advice.label !== '适宜骑行' && advice.label !== '—' && CYCLING_BG;
    const textColor = notRecommended ? theme.black : theme.white;
    const inner =
      `<p style="margin:0 0 8px;font-size:11px;letter-spacing:2px;color:${textColor};opacity:.85;">${title}</p>` +
      `<p style="margin:0;font-size:22px;font-weight:bold;color:${textColor};">${advice.label}</p>` +
      `<p style="margin:6px 0 0;font-size:12px;color:${textColor};opacity:.85;">${advice.reason}</p>`;
    // 不推荐：图片自然排在文字上方，下方文字区为白色背景 + 黑色字体
    const content = notRecommended
      ? `<section style="padding:0;">` +
        `<img src="${CYCLING_BG}" style="width:100%;height:auto;display:block;" />` +
        `<section style="background:${theme.cycleTextPanel};padding:16px 8px;">${inner}</section>` +
        `</section>`
      : `<section style="padding:18px 8px;">${inner}</section>`;
    return `<td style="width:46%;background:${color};padding:0;text-align:center;vertical-align:top;">${content}</td>`;
  };

  // 全部用 section + table + 内联实色样式，禁用 div/渐变/flex（微信白名单不支持）
  const t = theme;
  const html = [
    `<section style="max-width:100%;margin:0;padding:0 0 8px;background:${t.paper};color:${t.ink};font-family:-apple-system,BlinkMacSystemFont,'Helvetica Neue','PingFang SC','Microsoft YaHei',sans-serif;line-height:1.85;font-size:15px;">`,

    // 刊头
    `<section style="padding:34px 24px 20px;text-align:center;">`,
    `<p style="margin:0 0 12px;font-size:11px;letter-spacing:5px;color:${t.accentSoft};">THE DAILY JOURNAL · ${city.name}</p>`,
    `<p style="margin:0;font-size:27px;font-weight:bold;letter-spacing:7px;color:${t.ink};">日出日落日报</p>`,
    `<p style="margin:12px 0 0;font-size:12px;letter-spacing:2px;color:${t.inkFaint};">NO. ${issueNo}　·　${todayDate}</p>`,
    `</section>`,

    // 主视觉：两个大号时刻
    `<section style="margin:0 24px 30px;">`,
    `<table style="width:100%;border-collapse:collapse;">`,
    `<tr>`,
    `<td style="width:50%;background:${t.sunsetCard};padding:22px 6px;text-align:center;vertical-align:top;">`,
    `<p style="margin:0 0 10px;font-size:11px;letter-spacing:3px;color:${t.accentSoft};">TODAY · 日落</p>`,
    `<p style="margin:0;font-size:38px;font-weight:bold;letter-spacing:1px;color:${t.accent};">${sunset}</p>`,
    `<p style="margin:10px 0 0;font-size:12px;color:${t.inkFaint};">${todayDate}</p>`,
    `</td>`,
    `<td style="width:4%;"></td>`,
    `<td style="width:46%;background:${t.skyCard};padding:22px 6px;text-align:center;vertical-align:top;">`,
    `<p style="margin:0 0 10px;font-size:11px;letter-spacing:3px;color:${t.skyLabel};">TOMORROW · 日出</p>`,
    `<p style="margin:0;font-size:38px;font-weight:bold;letter-spacing:1px;color:${t.skyInk};">${sunrise}</p>`,
    `<p style="margin:10px 0 0;font-size:12px;color:${t.inkFaint};">${tomorrowDate}</p>`,
    `</td>`,
    `</tr>`,
    `</table>`,
    `</section>`,

    // 01 光影刻度
    sectionTitle('01', '摄影指数'),
    `<section style="margin:0 24px 30px;">`,
    `<table style="width:100%;border-collapse:collapse;font-size:14px;">`,
    row('白昼时长', fmtDuration(today.dayLength), false),
    row('黄金时刻 · 傍晚', golden, true),
    row('蓝调时刻 · 傍晚', blue, false),
    row('月相 / 亮度', `${moonPhase} · ${illumination}`, true),
    `</table>`,
    `</section>`,

    // 02 天气与风
    sectionTitle('02', '天气与风'),
    `<section style="margin:0 24px 8px;">`,
    `<table style="width:100%;border-collapse:collapse;">`,
    `<tr>`,
    `<td style="width:50%;background:${t.weatherToday};padding:16px 8px;text-align:center;vertical-align:top;">`,
    `<p style="margin:0 0 8px;font-size:11px;letter-spacing:2px;color:${t.accentSoft};">今天 · 日落时</p>`,
    `<p style="margin:0;font-size:21px;font-weight:bold;color:${t.accent};">${wDesc.icon} ${wDesc.label}</p>`,
    `<p style="margin:6px 0 0;color:${t.ink};">${temp(wt.tempMax)} / ${temp(wt.tempMin)}</p>`,
    `<p style="margin:2px 0 0;font-size:13px;color:${t.inkMuted};">${windLevel(wt.windSpeed)} · ${windDirText(wt.windDir)}</p>`,
    `<p style="margin:2px 0 0;font-size:13px;color:${t.inkMuted};">降水 ${precipText(wt.precipProb)}</p>`,
    `</td>`,
    `<td style="width:4%;"></td>`,
    `<td style="width:46%;background:${t.skyWeather};padding:16px 8px;text-align:center;vertical-align:top;">`,
    `<p style="margin:0 0 8px;font-size:11px;letter-spacing:2px;color:${t.skyLabel};">明天 · 日出时</p>`,
    `<p style="margin:0;font-size:21px;font-weight:bold;color:${t.skyInk};">${wDescTomorrow.icon} ${wDescTomorrow.label}</p>`,
    `<p style="margin:6px 0 0;color:${t.ink};">${temp(wTomorrow.tempMax)} / ${temp(wTomorrow.tempMin)}</p>`,
    `<p style="margin:2px 0 0;font-size:13px;color:${t.inkMuted};">${windLevel(wTomorrow.windSpeed)} · ${windDirText(wTomorrow.windDir)}</p>`,
    `<p style="margin:2px 0 0;font-size:13px;color:${t.inkMuted};">降水 ${precipText(wTomorrow.precipProb)}</p>`,
    `</td>`,
    `</tr>`,
    `</table>`,
    currentLine,
    `</section>`,

    // 03 骑行指数：不推荐骑行时切换为背景图（tuixing.jpg）
    sectionTitle('03', '骑行指数'),
    `<section style="margin:0 24px 30px;">`,
    `<table style="width:100%;border-collapse:collapse;">`,
    `<tr>`,
    cycleCell('今天 · 日落骑行', wt, t.cycleToday),
    `<td style="width:4%;"></td>`,
    cycleCell('明天 · 日出骑行', wTomorrow, t.cycleTomorrow),
    `</tr>`,
    `</table>`,
    `</section>`,

    // 引文
    `<section style="margin:22px 24px 30px;background:${t.quoteBg};border-left:3px solid ${t.accent};padding:18px 20px;">`,
    `<p style="margin:0;font-size:16px;color:${t.quoteInk};line-height:1.9;">${poeticLine(sunset)}</p>`,
    `</section>`,

    // 页脚
    `<section style="margin:0 24px;padding-top:18px;border-top:1px solid ${t.hairline};text-align:center;color:${t.inkFaint};font-size:12px;">`,
    `<p style="margin:2px 0;">${config.content.attribution}</p>`,
    `<p style="margin:2px 0;letter-spacing:1px;">每天 09:00，陪你看天亮天黑</p>`,
    `</section>`,

    `</section>`,
  ].join('');

  // 封面 HTML：用 Playwright 截成 PNG（见 cover.js）。封面截图在浏览器里渲染，渐变可用。
  const coverHtml = `
<!DOCTYPE html><html><head><meta charset="utf-8"></head>
<body style="margin:0;">
<div id="cover" style="width:900px;height:383px;background:linear-gradient(135deg,${t.coverDark} 0%,${t.coverMid} 55%,${t.coverLight} 100%);position:relative;overflow:hidden;font-family:'PingFang SC','Microsoft YaHei',sans-serif;color:${t.white};">
  <div style="position:absolute;bottom:-60px;right:80px;width:240px;height:240px;border-radius:50%;background:radial-gradient(circle,${t.coverSunCore},${t.coverSunEdge});opacity:.9;"></div>
  <div style="position:absolute;bottom:0;left:0;right:0;height:120px;background:linear-gradient(0deg,${t.coverShade},transparent);"></div>
  <div style="position:absolute;top:48px;left:56px;">
    <div style="font-size:18px;letter-spacing:6px;opacity:.85;">THE DAILY JOURNAL · ${city.name}</div>
    <div style="font-size:56px;font-weight:800;margin-top:14px;letter-spacing:2px;">今日日落 ${sunset}</div>
    <div style="font-size:30px;margin-top:8px;opacity:.95;">明日日出 ${sunrise}</div>
  </div>
  <div style="position:absolute;bottom:26px;left:56px;font-size:16px;letter-spacing:2px;opacity:.8;">NO. ${issueNo}　·　${todayDate}</div>
</div>
</body></html>`;

  return {
    title,
    digest,
    author: config.content.author,
    html,
    coverHtml,
    times: { sunset, sunrise, todayDate, tomorrowDate },
  };
}

module.exports = { buildArticle, fmtTime, fmtDate, fmtDuration, cyclingAdvice };
