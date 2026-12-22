import { writeFileSync } from 'node:fs'

const argument = process.argv[2] ?? process.env.CASHROUTE_BACKEND_ORIGIN
const origin = URL.canParse(argument ?? '') ? new URL(argument) : null

if (!origin || origin.protocol !== 'https:' || origin.username || origin.password ||
    origin.pathname !== '/' || origin.search || origin.hash) {
  console.error('Pass the Laravel HTTPS origin, for example npm run configure:vercel -- https://YOUR-UPPCODER-HOST')
  process.exit(1)
}

const config = {
  $schema: 'https://openapi.vercel.sh/vercel.json',
  framework: 'vite',
  installCommand: 'npm ci',
  buildCommand: 'npm run build:vercel',
  outputDirectory: 'dist',
  rewrites: [
    { source: '/api/:path*', destination: origin.origin + '/api/:path*' },
    { source: '/sanctum/csrf-cookie', destination: origin.origin + '/sanctum/csrf-cookie' },
    { source: '/(.*)', destination: '/index.html' },
  ],
}

writeFileSync(new URL('../vercel.json', import.meta.url), JSON.stringify(config, null, 2) + '\n')
console.log('Generated vercel.json for ' + origin.origin)
