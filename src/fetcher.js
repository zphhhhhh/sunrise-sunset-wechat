'use strict';

/**
 * 数据抓取：当天日落 + 次日日出。
 * 主源 sunrise-sunset.org v2（返回本地时区 ISO8601），失败自动切 Open-Meteo。
 * 附带按日期的本地缓存，避免同一天重复请求。
 */

const fs = require('fs');
const path = require('path');
const config = require('../config');

const CACHE_FILE = path.join(config.paths.state, 'solar-cache.json');

function readCache() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch (_) {
    return {};
  }
}

function writeCache(cache) {
  try {
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2));
  } catch (e) {
    console.warn('[fetcher] 写缓存失败（可忽略）:', e.message);
  }
}

/** 本地日期 YYYY-MM-DD（按配置时区，用 Intl 保证服务器时区无关） */
function localDate(offsetDays = 0, timeZone = config.city.timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(Date.now() + offsetDays * 86400000);
  const get = (t) => parts.find((p) => p.type === t).value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

async function fetchWithRetry(url, retries = config.api.retries) {
  let lastErr;
  for (let i = 0; i <= retries; i++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), config.api.timeoutMs);
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      lastErr = e;
      if (i < retries) await new Promise((r) => setTimeout(r, 800 * (i + 1)));
    }
  }
  throw lastErr;
}

/** 主源：sunrise-sunset.org v2，一次请求拿两天 */
async function fetchPrimary(dateStr, nextDateStr) {
  const url = `${config.api.primary}?lat=${config.city.lat}&lng=${config.city.lng}&date_start=${dateStr}&date_end=${nextDateStr}`;
  const data = await fetchWithRetry(url);
  if (!data.days || data.days.length < 2) throw new Error('主源返回天数不足');
  const [today, tomorrow] = data.days;
  if (!today.sunset || !tomorrow.sunrise) throw new Error('主源缺少日落/日出字段');
  return {
    source: 'sunrise-sunset.org',
    city: config.city,
    today: {
      date: today.date,
      sunrise: today.sunrise,
      sunset: today.sunset,
      goldenHour: today.golden_hour || null,
      blueHour: today.blue_hour || null,
      dayLength: today.day_length || null,
      moonPhase: today.moon_phase || null,
      moonIllumination: today.moon_illumination ?? null,
    },
    tomorrow: {
      date: tomorrow.date,
      sunrise: tomorrow.sunrise,
      sunset: tomorrow.sunset,
      goldenHour: tomorrow.golden_hour || null,
    },
  };
}

/** 备用源：Open-Meteo（无 golden hour，但足够可靠） */
async function fetchFallback(dateStr, nextDateStr) {
  const url = `${config.api.fallback}?latitude=${config.city.lat}&longitude=${config.city.lng}&daily=sunrise,sunset&timezone=${encodeURIComponent(config.city.timezone)}&start_date=${dateStr}&end_date=${nextDateStr}`;
  const data = await fetchWithRetry(url);
  if (!data.daily || !data.daily.sunset || !data.daily.sunrise) throw new Error('备用源数据异常');
  return {
    source: 'open-meteo',
    city: config.city,
    today: {
      date: dateStr,
      sunrise: data.daily.sunrise[0],
      sunset: data.daily.sunset[0],
      goldenHour: null,
      blueHour: null,
      dayLength: null,
    },
    tomorrow: {
      date: nextDateStr,
      sunrise: data.daily.sunrise[1],
      sunset: data.daily.sunset[1],
      goldenHour: null,
    },
  };
}

/**
 * 附加源：Open-Meteo 天气 + 风。失败不影响主流程（天气卡片降级为 —）。
 * 用 daily 拿当天/次日预报，用 current 拿实时观测。
 */
async function fetchWeather(dateStr, nextDateStr) {
  const params = [
    `latitude=${config.city.lat}`,
    `longitude=${config.city.lng}`,
    'daily=weather_code,temperature_2m_max,temperature_2m_min,wind_speed_10m_max,wind_direction_10m_dominant,precipitation_probability_max',
    'current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m,relative_humidity_2m',
    `timezone=${encodeURIComponent(config.city.timezone)}`,
    `start_date=${dateStr}`,
    `end_date=${nextDateStr}`,
  ].join('&');
  const data = await fetchWithRetry(`${config.api.fallback}?${params}`);
  const d = data.daily || {};
  const at = (arr, i) => (Array.isArray(arr) && arr[i] != null ? arr[i] : null);
  const today = {
    weatherCode: at(d.weather_code, 0),
    tempMax: at(d.temperature_2m_max, 0),
    tempMin: at(d.temperature_2m_min, 0),
    windSpeed: at(d.wind_speed_10m_max, 0),
    windDir: at(d.wind_direction_10m_dominant, 0),
    precipProb: at(d.precipitation_probability_max, 0),
  };
  const tomorrow = {
    weatherCode: at(d.weather_code, 1),
    tempMax: at(d.temperature_2m_max, 1),
    tempMin: at(d.temperature_2m_min, 1),
    windSpeed: at(d.wind_speed_10m_max, 1),
    windDir: at(d.wind_direction_10m_dominant, 1),
    precipProb: at(d.precipitation_probability_max, 1),
  };
  const cur = data.current || {};
  return {
    source: 'open-meteo',
    today,
    tomorrow,
    current: {
      time: cur.time || null,
      temp: cur.temperature_2m ?? null,
      weatherCode: cur.weather_code ?? null,
      windSpeed: cur.wind_speed_10m ?? null,
      windDir: cur.wind_direction_10m ?? null,
      humidity: cur.relative_humidity_2m ?? null,
    },
  };
}

/** WMO 天气码 -> 中文描述 + 简短符号 */
function weatherText(code) {
  if (code == null) return { label: '—', icon: '·' };
  const c = Number(code);
  if (c === 0) return { label: '晴', icon: '☀' };
  if (c === 1) return { label: '晴间多云', icon: '☀' };
  if (c === 2) return { label: '多云', icon: '⛅' };
  if (c === 3) return { label: '阴', icon: '☁' };
  if (c === 45 || c === 48) return { label: '雾', icon: '≡' };
  if (c >= 51 && c <= 57) return { label: '毛毛雨', icon: '↧' };
  if (c >= 61 && c <= 67) return { label: '雨', icon: '☂' };
  if (c >= 71 && c <= 77) return { label: '雪', icon: '❄' };
  if (c >= 80 && c <= 82) return { label: '阵雨', icon: '☂' };
  if (c >= 85 && c <= 86) return { label: '阵雪', icon: '❄' };
  if (c >= 95) return { label: '雷阵雨', icon: '⚡' };
  return { label: '—', icon: '·' };
}

/** km/h -> 蒲福风级（0-12 级） */
function beaufort(kmh) {
  if (kmh == null) return null;
  const v = Number(kmh);
  if (v < 1) return 0;
  if (v < 6) return 1;
  if (v < 12) return 2;
  if (v < 20) return 3;
  if (v < 29) return 4;
  if (v < 39) return 5;
  if (v < 50) return 6;
  if (v < 62) return 7;
  if (v < 75) return 8;
  if (v < 89) return 9;
  if (v < 103) return 10;
  if (v < 118) return 11;
  return 12;
}

/** 风向角度 -> 中文方位 */
function windDirText(deg) {
  if (deg == null) return '—';
  const dirs = ['北', '东北', '东', '东南', '南', '西南', '西', '西北'];
  return dirs[Math.round(Number(deg) / 45) % 8] + '风';
}

/**
 * 获取日报数据。
 * @param {object} opts
 * @param {boolean} opts.noCache 跳过缓存（调试用）
 * @returns {Promise<object>} { source, city, today, tomorrow, fetchedAt }
 */
async function getDailySolar(opts = {}) {
  const dateStr = localDate(0);
  const nextDateStr = localDate(1);
  const cache = readCache();
  const cacheKey = `${config.city.lat},${config.city.lng}|${dateStr}`;

  if (!opts.noCache && cache[cacheKey]) {
    console.log('[fetcher] 命中本地缓存:', cacheKey);
    return cache[cacheKey];
  }

  let result;
  try {
    console.log('[fetcher] 请求主源 sunrise-sunset.org v2 ...');
    result = await fetchPrimary(dateStr, nextDateStr);
  } catch (e) {
    console.warn('[fetcher] 主源失败，切换备用源:', e.message);
    result = await fetchFallback(dateStr, nextDateStr);
  }

  // 附加天气/风级：失败只降级，不影响日出日落主流程
  try {
    console.log('[fetcher] 请求天气/风级 (Open-Meteo) ...');
    result.weather = await fetchWeather(dateStr, nextDateStr);
  } catch (e) {
    console.warn('[fetcher] 天气/风级获取失败，卡片将显示 —:', e.message);
    result.weather = null;
  }

  result.fetchedAt = new Date().toISOString();
  result.cacheKey = cacheKey;
  cache[cacheKey] = result;
  writeCache(cache);
  return result;
}

module.exports = { getDailySolar, localDate, fetchWithRetry, weatherText, beaufort, windDirText };
