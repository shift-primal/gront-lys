import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { paraglideVitePlugin } from '@inlang/paraglide-js'

// Server code reads process.env at runtime; locally that comes from the root .env.
if (existsSync('../../.env')) process.loadEnvFile('../../.env')

export default defineConfig({
  envDir: '../../',
  resolve: { tsconfigPaths: true },
  build: {
    rolldownOptions: {
      onwarn(warning, warn) {
        if (warning.code !== 'MODULE_LEVEL_DIRECTIVE') warn(warning)
      },
    },
  },
  plugins: [
    paraglideVitePlugin({
      project: '../../packages/i18n/project.inlang',
      outdir: '../../packages/i18n/src/paraglide',
      strategy: ['baseLocale'],
      emitTsDeclarations: true,
    }),
    nitro({ plugins: ['./src/nitro/startup.ts'] }),
    tanstackStart(),
    viteReact(),
  ],
})
