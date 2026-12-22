$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!(Test-Path '.local/pg/PG_VERSION')) {
  if (Test-Path '.env.local') { throw 'Existing .env.local detected. Use npm run db:setup with your configured database.' }
  New-Item -ItemType Directory -Force -Path .local | Out-Null
  $pw = node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  $secret = node -e "console.log(require('crypto').randomBytes(40).toString('hex'))"
  $pw | Set-Content -Encoding ascii .local/password
  initdb -D .local/pg --encoding=UTF8 --locale=C -U twiggy -A scram-sha-256 --pwfile=.local/password
  if ($LASTEXITCODE) { throw 'Postgres initialization failed' }
  "DATABASE_URL=postgresql://twiggy:$pw@127.0.0.1:55437/postgres`nBETTER_AUTH_SECRET=$secret`nBETTER_AUTH_URL=http://localhost:3000" | Set-Content -Encoding ascii .env.local
  Clear-Content .local/password
}
pg_ctl -D .local/pg status
if ($LASTEXITCODE) { pg_ctl -D .local/pg -l .local/pg.log -o "-p 55437 -h 127.0.0.1" -w start }
