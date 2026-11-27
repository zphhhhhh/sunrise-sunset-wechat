'use strict';

/** PM2 部署配置：保证进程常驻，崩溃自动重启。 */

module.exports = {
  apps: [
    {
      name: 'sunrise-sunset-wechat',
      script: './src/index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '300M',
      env: {
        NODE_ENV: 'production',
        TZ: 'Asia/Shanghai',
        PUBLISHER_TYPE: 'browser',
        HEADLESS: 'true',
      },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      time: true,
    },
  ],
};
