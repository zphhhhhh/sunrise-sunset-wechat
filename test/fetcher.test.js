'use strict';

/** 纯函数单测：无需网络，node --test 直接跑。 */

const test = require('node:test');
const assert = require('node:assert/strict');
const { weatherText, beaufort, windDirText, localDate } = require('../src/fetcher');

test('weatherText：WMO 天气码映射', () => {
  assert.deepEqual(weatherText(0), { label: '晴', icon: '☀' });
  assert.deepEqual(weatherText(3), { label: '阴', icon: '☁' });
  assert.deepEqual(weatherText(45), { label: '雾', icon: '≡' });
  assert.deepEqual(weatherText(61), { label: '雨', icon: '☂' });
  assert.deepEqual(weatherText(95), { label: '雷阵雨', icon: '⚡' });
  assert.equal(weatherText(null).label, '—');
  assert.equal(weatherText(999).label, '雷阵雨'); // >=95 统一归为雷阵雨
});

test('beaufort：km/h 转蒲福风级', () => {
  assert.equal(beaufort(null), null);
  assert.equal(beaufort(0), 0);
  assert.equal(beaufort(5), 1);
  assert.equal(beaufort(12), 3);  // <20 → 3 级
  assert.equal(beaufort(20), 4);  // <29 → 4 级
  assert.equal(beaufort(40), 6);
  assert.equal(beaufort(200), 12);
});

test('windDirText：风向角度转中文方位', () => {
  assert.equal(windDirText(0), '北风');
  assert.equal(windDirText(90), '东风');
  assert.equal(windDirText(180), '南风');
  assert.equal(windDirText(270), '西风');
  assert.equal(windDirText(45), '东北风');
  assert.equal(windDirText(null), '—');
});

test('localDate：按配置时区返回 YYYY-MM-DD', () => {
  assert.match(localDate(0), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(localDate(1), /^\d{4}-\d{2}-\d{2}$/);
  assert.notEqual(localDate(0, 'UTC'), undefined);
});
