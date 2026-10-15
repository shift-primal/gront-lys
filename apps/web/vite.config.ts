import { paraglideVitePlugin } from '@inlang/paraglide-js'
import tailwindcss from '@tailwindcss/vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import { nitro } from 'nitro/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  envDir: '../../',
  resolve: { tsconfigPaths: true },
  // Vite sends every server error to every open page as an overlay, so a request one e2e test
  // drops mid body would block the clicks of an unrelated test. The e2e server turns it off.
  server: { hmr: { overlay: process.env.ERROR_OVERLAY !== 'off' } },
  // The dev scan finds `@better-auth/utils/otp` but not the subpaths it imports itself, so a cold
  // dev server bundled them on the first page view and reloaded that page mid test. Naming them
  // here bundles them up front.
  optimizeDeps: {
    include: [
      '@better-auth/utils',
      '@better-auth/utils/base64',
      '@better-auth/utils/binary',
      '@better-auth/utils/hash',
      '@better-auth/utils/hmac',
      '@better-auth/utils/otp',
      '@better-auth/utils/password',
      '@better-auth/utils/random',
    ],
  },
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
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
})
