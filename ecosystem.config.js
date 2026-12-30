// Lee REDIS_URL del entorno o del archivo .env (PM2 no carga .env por sí solo).
const fs = require('fs');
const path = require('path');

function readEnvVar(name) {
  if (process.env[name]) return process.env[name];
  try {
    const content = fs.readFileSync(path.join(__dirname, '.env'), 'utf8');
    const line = content.split(/\r?\n/).find((l) => l.trim().startsWith(`${name}=`));
    if (!line) return undefined;
    return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '') || undefined;
  } catch {
    return undefined;
  }
}

// Socket.IO solo funciona con varias copias del servidor si comparten Redis (ver src/apis/socket/redis-io.adapter.ts).
// Sin REDIS_URL se corre UNA copia para que los mensajes en tiempo real lleguen siempre. PM2_INSTANCES lo fuerza.
const instances = process.env.PM2_INSTANCES || (readEnvVar('REDIS_URL') ? 'max' : 1);

module.exports = {
  apps: [
    {
      name: 'fixora-app-backend',
      script: './dist/src/main.js',
      instances, // 'max' con Redis (todos los núcleos); 1 sin Redis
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
