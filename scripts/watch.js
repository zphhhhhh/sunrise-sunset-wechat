'use strict';

/**
 * 开发期预览自动刷新：监听 src/ 与 config.js，每次代码改动后自动重新生成预览到 preview/。
 * 预览产物不写入 output/（那是正式产物目录），也不触发公众号发布。
 *
 * 用法：npm run watch（Ctrl+C 退出）
 */

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const config = require('../config');

const PREVIEW_DIR = config.paths.preview;
const WATCH_ROOTS = [path.join(config.ROOT, 'src'), path.join(config.ROOT, 'config.js')];
const IGNORE = /(^|[\\/])(node_modules|\.git|preview|output|state)([\\/]|$)/;

fs.mkdirSync(PREVIEW_DIR, { recursive: true });

let running = false;
let pending = false;
let timer = null;

function changedFiles(dir, list = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (_) {
    return list;
  }
  for (const ent of entries) {
    if (IGNORE.test(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) changedFiles(full, list);
    else if (/\.(js|json|css|html)$/.test(ent.name)) list.push(full);
  }
  return list;
}

function snapshot() {
  const map = new Map();
  for (const root of WATCH_ROOTS) {
    if (!fs.existsSync(root)) continue;
    const stat = fs.statSync(root);
    if (stat.isFile()) {
      map.set(root, `${stat.mtimeMs}:${stat.size}`);
    } else {
      for (const f of changedFiles(root)) {
        const s = fs.statSync(f);
        map.set(f, `${s.mtimeMs}:${s.size}`);
      }
    }
  }
  return map;
}

let last = snapshot();

function runPreview() {
  if (running) {
    pending = true;
    return;
  }
  running = true;
  console.log('\n[watch] 检测到代码变更，重新生成预览 ...');
  const child = spawn(process.execPath, [path.join(__dirname, 'preview.js')], {
    cwd: config.ROOT,
    stdio: 'inherit',
  });
  child.on('exit', (code) => {
    running = false;
    console.log(`[watch] 预览生成${code === 0 ? '完成' : '失败（code ' + code + '）'}。`);
    if (pending) {
      pending = false;
      schedule();
    }
  });
}

function schedule() {
  clearTimeout(timer);
  // 防抖：编辑器保存时往往连续触发多次
  timer = setTimeout(() => {
    const now = snapshot();
    let diff = now.size !== last.size;
    if (!diff) {
      for (const [k, v] of now) {
        if (last.get(k) !== v) { diff = true; break; }
      }
    }
    if (diff) {
      last = now;
      runPreview();
    }
  }, 400);
}

console.log('[watch] 监听 src/ 与 config.js，代码一改动就重新生成 preview/ ...');
console.log('[watch] 按 Ctrl+C 退出。\n');
// 启动时先跑一次，让 preview/ 立刻有内容
runPreview();
const interval = setInterval(schedule, 800);

function stop() {
  clearInterval(interval);
  clearTimeout(timer);
  console.log('\n[watch] 已停止。');
  process.exit(0);
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
