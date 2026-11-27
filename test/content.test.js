'use strict';

/** buildArticle 单测：用固定数据构造文章，检查标题、正文结构与降级逻辑。 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { buildArticle, cyclingAdvice, fmtDuration } = require('../src/content');

const sample = {
  source: 'sunrise-sunset.org',
  city: { name: '石家庄', lat: 38.0428, lng: 114.5149, timezone: 'Asia/Shanghai' },
  today: {
    date: '2026-11-27',
    sunrise: '2026-11-27T06:50:00+08:00',
    sunset: '2026-11-27T17:02:00+08:00',
    goldenHour: { evening: { begin: '2026-11-27T16:20:00+08:00', end: '2026-11-27T16:55:00+08:00' } },
    blueHour: { evening: { begin: '2026-11-27T17:10:00+08:00', end: '2026-11-27T17:30:00+08:00' } },
    dayLength: 35520,
    moonPhase: 'Full Moon',
    moonIllumination: 0.96,
  },
  tomorrow: {
    date: '2026-11-28',
    sunrise: '2026-11-28T06:51:00+08:00',
    sunset: '2026-11-28T17:01:00+08:00',
  },
  fetchedAt: '2026-11-27T09:00:00Z',
};

test('buildArticle：标题包含城市与两个时刻', () => {
  const article = buildArticle(sample);
  assert.match(article.title, /石家庄/);
  assert.match(article.title, /日落 17:02/);
  assert.match(article.title, /日出 06:51/);
  assert.equal(article.author, '日出日落日报');
});

test('buildArticle：正文含各栏目且不用 div/flex/gradient', () => {
  const { html } = buildArticle(sample);
  for (const label of ['摄影指数', '天气与风', '骑行指数', '数据来源']) {
    assert.ok(html.includes(label), `缺少栏目: ${label}`);
  }
  assert.ok(!/<div\b/.test(html));
  assert.ok(!/linear-gradient|display:\s*flex/.test(html));
  assert.ok(html.includes('满月'), '月相未翻译为中文');
});

test('buildArticle：天气数据缺失时降级为 — 而不抛错', () => {
  const article = buildArticle({ ...sample, weather: null });
  assert.ok(article.html.includes('—'));
  assert.ok(article.digest.includes('白昼'));
});

test('cyclingAdvice：风力 >2 级或有雨则不推荐', () => {
  assert.equal(cyclingAdvice({ windSpeed: 20, weatherCode: 0 }).label, '推也是一种智慧');
  assert.equal(cyclingAdvice({ windSpeed: 5, weatherCode: 61 }).label, '推也是一种智慧');
  assert.equal(cyclingAdvice({ windSpeed: 5, weatherCode: 0 }).label, '适宜骑行');
  assert.equal(cyclingAdvice(null).label, '—');
});

test('fmtDuration：秒数转中文时长', () => {
  assert.equal(fmtDuration(35520), '9小时52分');
  assert.equal(fmtDuration(1800), '30分钟');
  assert.equal(fmtDuration(null), '—');
});
