import { realpathSync } from 'node:fs'
import { defineConfig, normalizePath } from 'vite'
import react from '@vitejs/plugin-react'
import adonisjs from '@adonisjs/vite/client'

/** Builds Vite deny globs for private files under lexical and canonical app roots. */
export function privateFilesDenyPatterns(root: string): string[] {
  const resolvedRoot = normalizePath(root)
  let canonicalRoot = resolvedRoot
  try {
    canonicalRoot = realpathSync(root)
  } catch {
    // Keep the configured path when the root is not present yet (for example during config tests).
  }
  const roots = new Set([resolvedRoot, normalizePath(canonicalRoot)])
  for (const candidate of [process.cwd(), process.env.PWD]) {
    if (!candidate) continue
    try {
      // Include PWD only when it is a lexical alias of this app root, not another project.
      if (realpathSync(candidate) === realpathSync(canonicalRoot))
        roots.add(normalizePath(candidate))
    } catch {
      // Ignore unavailable working-directory aliases; the configured roots remain covered.
    }
  }
  return [...roots].map((path) => `${path.replace(/[\\^$.*+?()[\]{}|!]/g, '\\$&')}/tmp/**`)
}

/** Configures the starter’s Vite build and development file restrictions. */
export default defineConfig({
  plugins: [
    react(),
    adonisjs({ entryPoints: ['inertia/app.tsx'], reload: ['resources/views/**/*.edge'] }),
  ],

  /**
   * Define aliases for importing modules from
   * your frontend code
   */
  resolve: {
    alias: {
      '~/': `${import.meta.dirname}/inertia/`,
      '@generated': `${import.meta.dirname}/.adonisjs/client/`,
    },
  },

  server: {
    fs: {
      // Vite replaces the default deny array when an app supplies its own.
      deny: [
        '.env',
        '.env.*',
        '*.{crt,pem,key,p12,pfx,cer,der}',
        '.npmrc',
        '.yarnrc.yml',
        '**/.git/**',
        '**/*.sqlite3',
        '**/*.sqlite3-*',
        // Also cover the mailbox through directory symlinks when Vite receives a lexical path.
        '**/tmp/mailbox/**',
        // This app's tmp/ holds the SQLite database and the development mailbox. Anchored to the
        // app, so a project stored under some other tmp folder stays servable.
        ...privateFilesDenyPatterns(import.meta.dirname),
      ],
    },
    watch: {
      ignored: ['**/storage/**', '**/tmp/**'],
    },
  },
})
