'use strict';

/**
 * 全局配色表。
 * 正文与封面所有颜色都从这里取值；修改配色只需改本文件，无需碰 content.js。
 *
 * 色值格式：'#RRGGBB'（含 alpha 的用 8 位 '#AARRGGBB' 或 rgba(...) 字符串）。
 */

const theme = {
  // ---- 暖色系：正文底色 / 主文字 / 日落（今天）----
  paper: '#fdfaf5',          // 正文底色（米白）
  ink: '#3b2f2a',            // 主文字（深褐）
  inkMuted: '#8c735f',       // 次要文字（表头标签）
  inkFaint: '#a08a75',       // 弱化文字（日期 / 页脚）
  accent: '#b5651d',         // 主强调色（焦糖色）
  accentSoft: '#b08968',     // 浅焦糖（栏目标签）
  accentGold: '#c9a227',     // 栏目编号金色
  quoteInk: '#6b4f3a',       // 引文文字
  hairline: '#e8dccd',       // 分隔线 / 表边框
  rowShade: '#fdf8f1',       // 表格斑马纹底色
  sunsetCard: '#fff4e6',     // 今天日落时刻卡底色
  weatherToday: '#fff6ea',   // 今天天气卡底色
  quoteBg: '#f6ecdf',        // 引文区底色

  // ---- 浅蓝系：明天日出 ----
  skyCard: '#e3f2fd',        // 明天日出时刻卡底色
  skyWeather: '#eaf4fb',     // 明天天气卡底色
  skyLabel: '#6b8fa8',       // 明天标签文字
  skyInk: '#2f5f7f',         // 明天时刻 / 天气强调字

  // ---- 浅绿系：骑行指数 ----
  cycleToday: '#66bb6a',     // 今天骑行卡底色
  cycleTomorrow: '#81c784',  // 明天骑行卡底色
  white: '#ffffff',          // 骑行卡文字（适宜时）
  black: '#000000',          // 骑行卡文字（不推荐时）
  cycleTextPanel: '#ffffff', // 不推荐时的文字区白底

  // ---- 封面（浏览器渲染，可用渐变）----
  coverDark: '#7b3f20',
  coverMid: '#b5651d',
  coverLight: '#e8a33d',
  coverSunCore: '#ffe4a3',
  coverSunEdge: '#e8952f',
  coverShade: 'rgba(60,25,10,.35)',

  // ---- DesignKit 调色板（来源：UIColorExtension.swift）----
  // 动态颜色按 light 模式取值记录；dark 值附在 *Dark 变量中，便于后续主题扩展。
  // 每行备注保留了 Swift 中的原始变量名 / 十六进制值与中文说明。
  designKit: {
    primary: '#21c38f',          // .primary —— light 0xFF21C38F（主色绿）
    primaryDark: '#000000',      // .primary —— dark 0xFF000000
    mainApp: '#f5f5f5',          // .main_app —— light 0xFFF5F5F5（App 主背景）
    mainAppDark: '#000000',      // .main_app —— dark 0xFF000000
    red: '#ff4351',              // .red —— 0xFFFF4351
    orange: '#feae1b',           // .orange —— 0xFFFEAE1B
    grey: '#eeeeee',             // .grey —— 0xFFEEEEEE
    blue: '#229ffd',             // .blue —— 0xFF229FFD
    green: '#a5de37',            // .green —— 0xFFA5DE37
    purple: '#7b72e9',           // .purple —— 0xFF7B72E9
    black: '#0c0c0c',            // .black —— 0xFF0C0C0C
    background: '#f5f7f9',       // .F5F7F9Background —— 一级背景色，light 0xFFF5F7F9
    backgroundDark: '#17171a',   // .F5F7F9Background —— dark 0xFF17171A
    white: '#ffffff',            // .white —— 二级背景色 白色，light 0xFFFFFFFF
    whiteDark: '#222226',        // .white —— dark 0xFF222226
    card: '#f5f7f9',             // .F5F7F9Card —— 三级背景色，light 0xFFF5F7F9
    cardDark: '#2e2e33',         // .F5F7F9Card —— dark 0xFF2E2E33
    separator: '#eeeeee',        // .EEEEEEE —— 分割线颜色，light 0xFFEEEEEE
    separatorDark: '#323238',    // .EEEEEEE —— dark 0xFF323238
    textPrimary: '#222222',      // .color222222 —— 一级文字色，light 0xFF222222
    textPrimaryDark: '#d7d7d9',  // .color222222 —— dark 0xFFD7D7D9
    textSecondary: '#666666',    // .color666666 —— 二级文字色，light 0xFF666666
    textSecondaryDark: '#a3a3a6',// .color666666 —— dark 0xFFA3A3A6
    textTertiary: '#999999',     // .color999999 —— 三级文字色，light 0xFF999999
    textTertiaryDark: '#717173', // .color999999 —— dark 0xFF717173
  },
};

module.exports = theme;
