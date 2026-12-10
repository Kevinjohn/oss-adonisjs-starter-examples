import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from '@japa/runner'
import app from '@adonisjs/core/services/app'
import { isFileServingAllowed, normalizePath, resolveConfig } from 'vite'
import viteConfig, { privateFilesDenyPatterns } from '#vite-config'

test.group('vite private files', () => {
  test('vite denies tmp/ and keeps its default exclusions', async ({ assert }) => {
    const root = app.makePath()
    const defaults = await resolveConfig({ root, configFile: false }, 'serve')
    const configured = await resolveConfig({ root }, 'serve')

    assert.isTrue(configured.server.fs.strict)
    assert.includeMembers(configured.server.fs.deny, defaults.server.fs.deny)

    for (const file of [
      'tmp/mailbox/nested/.synthetic',
      'tmp/db.sqlite3',
      'tmp/db.sqlite3-wal',
      'tmp/test.sqlite3',
    ]) {
      const path = normalizePath(join(root, file))
      assert.isTrue(isFileServingAllowed(defaults, path), file)
      assert.isFalse(isFileServingAllowed(configured, path), file)
    }
    for (const file of ['tmp-notes/synthetic.txt', 'inertia/tmp/synthetic.ts']) {
      assert.isTrue(isFileServingAllowed(configured, normalizePath(join(root, file))), file)
    }
  })

  test('vite denies tmp files under roots with glob characters and symlink aliases', async ({
    assert,
  }) => {
    const directory = realpathSync(mkdtempSync(join(tmpdir(), 'vite-private-')))
    try {
      const realRoot = join(directory, 'Projects (2026) [private]', 'app')
      const alias = join(directory, 'alias')
      mkdirSync(join(realRoot, 'tmp'), { recursive: true })
      symlinkSync(realRoot, alias, 'junction')

      const allowed = await resolveConfig(
        {
          configFile: false,
          root: alias,
          server: { fs: { allow: [alias, realRoot], deny: [] } },
        },
        'serve'
      )
      const rootDeny = privateFilesDenyPatterns(alias)
      const deny = [...(viteConfig.server?.fs?.deny ?? []), ...rootDeny]
      const configured = await resolveConfig(
        {
          configFile: false,
          root: alias,
          server: { fs: { allow: [alias, realRoot], deny } },
        },
        'serve'
      )
      const lexicalPrivate = normalizePath(join(alias, 'tmp', 'mailbox', 'message.txt'))
      const canonicalPrivate = normalizePath(join(realRoot, 'tmp', 'mailbox', 'message.txt'))
      const lexicalNestedPrivate = normalizePath(join(alias, 'tmp', 'nested', 'private.txt'))
      const canonicalNestedPrivate = normalizePath(join(realRoot, 'tmp', 'nested', 'private.txt'))
      const lexicalPublic = normalizePath(join(alias, 'inertia', 'tmp', 'synthetic.ts'))
      const canonicalPublic = normalizePath(join(realRoot, 'inertia', 'tmp', 'synthetic.ts'))
      const escaped = (path: string) =>
        `${normalizePath(path).replace(/[\\^$.*+?()[\]{}|!]/g, '\\$&')}/tmp/**`

      assert.include(rootDeny, escaped(alias))
      assert.include(rootDeny, escaped(realRoot))
      for (const path of [
        lexicalPrivate,
        canonicalPrivate,
        lexicalNestedPrivate,
        canonicalNestedPrivate,
        lexicalPublic,
        canonicalPublic,
      ]) {
        assert.isTrue(isFileServingAllowed(allowed, path), path)
      }
      for (const path of [
        lexicalPrivate,
        canonicalPrivate,
        lexicalNestedPrivate,
        canonicalNestedPrivate,
      ]) {
        assert.isFalse(isFileServingAllowed(configured, path), path)
      }
      for (const path of [lexicalPublic, canonicalPublic]) {
        assert.isTrue(isFileServingAllowed(configured, path), path)
      }
      assert.include(deny, '**/tmp/mailbox/**')
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
