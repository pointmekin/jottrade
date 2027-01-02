import { defineConfig } from 'vitest/config';
import viteReact from '@vitejs/plugin-react';
import viteTsConfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [
    viteTsConfigPaths({
      projects: ['./tsconfig.json'],
    }),
    // Match the app build, so tests see the same compiler memoization.
    viteReact({
      babel: {
        plugins: ['babel-plugin-react-compiler'],
      },
    }),
  ],
  test: {
    globals: true,
    environment: 'node',
    // The default uses almost every core, and several checkouts can run tests at the same time.
    maxWorkers: process.env.CI ? undefined : 3,
    // Only the test roots of this checkout. The default include also finds each agent
    // worktree in .claude/worktrees/. e2e/ is the Playwright suite of `npm run verify`.
    include: ['src/**/*.{test,spec}.{ts,tsx}', 'scripts/**/*.{test,spec}.{ts,tsx}'],
    // React's act() only exists in development builds; NODE_ENV=test resolves production.
    env: { NODE_ENV: 'development' },
    // Node 26 has its own localStorage and sessionStorage, and Vitest keeps them in place of
    // the jsdom ones. Node 22 does not know the shorter --no-webstorage.
    poolOptions: { forks: { execArgv: ['--no-experimental-webstorage'] } },
  },
});
