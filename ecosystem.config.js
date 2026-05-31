module.exports = {
  apps: [
    {
      name: 'fixora-app-backend',
      script: './dist/src/main.js',
      instances: 'max', // usa todos los cores disponibles
      exec_mode: 'cluster',
      env: {
        NODE_ENV: 'production',
      },
      env_production: {
        NODE_ENV: 'production',
      },
      error_file: './logs/err.log',
      out_file: './logs/out.log',
      log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
      merge_logs: true,
      max_memory_restart: '500M',
      restart_delay: 3000,
      min_uptime: '10s',
      max_restarts: 10,
      watch: false,
      autorestart: true,
    },
  ],
};
