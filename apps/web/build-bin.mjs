import { build } from 'esbuild'

// The commands the web image carries in /app/bin (spec 0012, AC-18): `db-setup` (Railway's pre
// deploy), `seed` (staging's demo data) and `admin-create` (the first system admin). Each is one
// file, so the image needs no workspace or tsx; `db-setup` finds the migrations in /app/migrations.
await build({
  entryPoints: {
    'db-setup': '../../packages/db/src/scripts/setup.ts',
    seed: '../../packages/db/src/scripts/seed.ts',
    'admin-create': 'scripts/admin-create.ts',
  },
  outdir: 'bin',
  outExtension: { '.js': '.mjs' },
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  sourcemap: true,
  external: ['pg-native'],
  // Bundled CommonJS dependencies still call require() at runtime.
  banner: {
    js: "import { createRequire as __createRequire } from 'node:module'; const require = __createRequire(import.meta.url);",
  },
  logLevel: 'warning',
})
