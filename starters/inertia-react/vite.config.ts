import { defineConfig, normalizePath } from 'vite'
import react from '@vitejs/plugin-react'
import adonisjs from '@adonisjs/vite/client'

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
        // This app's tmp/ holds the SQLite database and the development mailbox. Anchored to the
        // app, so a project stored under some other tmp folder stays servable.
        `${normalizePath(import.meta.dirname)}/tmp/**`,
      ],
    },
    watch: {
      ignored: ['**/storage/**', '**/tmp/**'],
    },
  },
})
