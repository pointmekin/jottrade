import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import viteTsConfigPaths from 'vite-tsconfig-paths'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { SERVER_ONLY_FILES, SERVER_ONLY_PACKAGES } from './scripts/quality/server-only'

// The server code needs a database address to load. While the build prerenders,
// this one goes nowhere: the build needs no database, and a page that reads
// data fails the build. TanStack Start sets the variable and loads this file again.
if (process.env.TSS_PRERENDERING === 'true') {
  process.env.DATABASE_URL = 'postgresql://prerender:none@prerender.invalid/none'
}

const config = defineConfig({
  plugins: [
    devtools(),
    // this is the plugin that enables path aliases
    viteTsConfigPaths({
      projects: ['./tsconfig.json'],
    }),
    tailwindcss(),
    tanstackStart({
      // The production build fails when client code imports a server-only
      // module; dev serves a mock instead. Lists: scripts/quality/server-only.ts.
      importProtection: {
        client: {
          specifiers: SERVER_ONLY_PACKAGES,
          files: ['**/*.server.*', ...SERVER_ONLY_FILES.map((file) => `**/${file}`)],
        },
      },
      // The CDN serves these pages, with no server function. List only pages
      // that show the same HTML to every visitor.
      pages: [{ path: '/' }],
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoStaticPathsDiscovery: false,
      },
    }),
    // Must follow tanstackStart(). Nitro builds the server output Vercel serves.
    nitro({
      vercel: {
        config: {
          version: 3,
          // Once a day: the Vercel Hobby plan does not allow a shorter interval.
          crons: [{ path: '/api/cron/broker-sync', schedule: '15 21 * * *' }],
        },
      },
    }),
    viteReact({
      babel: {
        plugins: ['babel-plugin-react-compiler'],
      },
    }),
  ],
})

export default config
