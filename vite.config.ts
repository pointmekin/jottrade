import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'
import { tanstackStart } from '@tanstack/react-start/plugin/vite'
import viteReact from '@vitejs/plugin-react'
import viteTsConfigPaths from 'vite-tsconfig-paths'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'
import { SERVER_ONLY_FILES, SERVER_ONLY_PACKAGES } from './scripts/quality/server-only'

// The server code needs a database address and an auth address to load. While the
// build prerenders, these go nowhere: the build needs no database, and a page that
// reads data fails the build. In the deploy, `vercel pull` writes "[SENSITIVE]" for
// a protected value, and Better Auth rejects that as an address.
// TanStack Start sets TSS_PRERENDERING and loads this file again.
if (process.env.TSS_PRERENDERING === 'true') {
  process.env.DATABASE_URL = 'postgresql://prerender:none@prerender.invalid/none'
  process.env.BETTER_AUTH_URL = 'https://prerender.invalid'
  // Its start writes to the database.
  process.env.AI_CONNECTIONS = 'off'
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
      // `src/server.ts` selects the pages that get the styles in their HTML.
      server: { build: { inlineCss: true } },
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
      pages: [{ path: '/' }, { path: '/ai-tools' }],
      prerender: {
        enabled: true,
        crawlLinks: false,
        autoStaticPathsDiscovery: false,
      },
    }),
    // Must follow tanstackStart(). Nitro builds the server output Vercel serves.
    nitro({
      // A wrong value stops the start, not the first request.
      plugins: ['./src/lib/server-setup-plugin.ts'],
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
