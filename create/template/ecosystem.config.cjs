// pm2 配置：npm run pm2 启动，开机自启再运行一次 pm2 startup
// pm2 config: `npm run pm2` starts it; run `pm2 startup` once for start on boot
module.exports = {
  apps: [{
    name: '{{SLUG}}',
    script: 'bot.mjs',
    node_args: '--env-file-if-exists=.env',
    restart_delay: 5000,
    max_restarts: 50,
  }],
};
