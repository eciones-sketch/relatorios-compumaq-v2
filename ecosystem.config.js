module.exports = {
  apps: [
    {
      name: 'firebird-service',
      script: 'services/firebird-service.js',
      cwd: '/opt/relatorios-compumaq',
      env: {
        NODE_ENV: 'production',
        FIREBIRD_SERVICE_PORT: 4010,
        FIREBIRD_DATABASE: '192.168.32.10/3050:TREINAMENTO',
        FIREBIRD_USER: 'SYSDBA',
        FIREBIRD_PASSWORD: 'masterkey',
      },
    },
    {
      name: 'relatorios-next',
      script: 'node_modules/next/dist/bin/next',
      cwd: '/opt/relatorios-compumaq',
      args: 'start --hostname 0.0.0.0 --port 3010',
      env: {
        NODE_ENV: 'production',
        SQLITE_PATH: '/opt/relatorios-compumaq/data/compumaq.db',
        FIREBIRD_SERVICE_URL: 'http://localhost:4010',
        JWT_SECRET: 'compumaq-relatorios-prod-secret-2024',
        PGHOST: '100.94.37.35',
        PGPORT: '5432',
        PGDATABASE: 'compumaq',
        PGUSER: 'suporte',
        PGPASSWORD: '#compumaq#2022@',
      },
    },
  ],
};