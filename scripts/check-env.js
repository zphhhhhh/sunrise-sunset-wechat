'use strict';

/** 环境自检：Node 版本、网络、可选依赖、凭据。 */

const config = require('../config');

function line(label, value) {
  console.log(`${label.padEnd(28)} ${value}`);
}

(async () => {
  console.log('--- 环境自检 ---\n');
  line('Node 版本', process.version);
  line('目标城市', `${config.city.name} (${config.city.lat}, ${config.city.lng})`);
  line('发布渠道', config.publisher.type);
  // browser 模式强制有界面（微信风控要求），headless 配置仅对其他渠道有意义
  if (config.publisher.type === 'browser') line('发布模式', '有界面（强制，扫码登录需要）');

  if (config.publisher.type === 'browser') {
    const fs = require('fs');
    line('登录态文件', fs.existsSync(config.publisher.stateFile) ? '已存在' : '缺失 → 运行时扫码登录即可');
  }
  if (config.publisher.type === 'official') {
    line('WECHAT_APP_ID', config.wechat.appId ? '已设置' : '未设置');
    line('WECHAT_APP_SECRET', config.wechat.appSecret ? '已设置' : '未设置');
  }

  process.stdout.write('检查接口连通性 ... ');
  try {
    const controller = new AbortController();
    const t = setTimeout(() => controller.abort(), 10000);
    const res = await fetch(
      `${config.api.primary}?lat=${config.city.lat}&lng=${config.city.lng}`,
      { signal: controller.signal }
    );
    clearTimeout(t);
    line('OK', `HTTP ${res.status}`);
  } catch (e) {
    line('失败', e.message);
  }
  console.log('\n自检结束。');
})();
