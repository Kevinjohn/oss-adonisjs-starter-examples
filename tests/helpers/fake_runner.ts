import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { CommandOutput, CommandRunner } from '../../src/command_runner.ts'

/** Records the command, arguments and execution context for a test assertion. */
export interface FakeCall {
  command: string
  args: string[]
  cwd: string
  env: NodeJS.ProcessEnv
  interactive?: boolean
}

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

/**
 * A command runner that records calls and imitates the files app setup commands write.
 */
export function fakeRunner(outputs: Record<string, CommandOutput> = {}) {
  const calls: FakeCall[] = []
  const started: string[] = []
  const stopped: string[] = []
  const runner: CommandRunner = {
    async run(command, args, options) {
      calls.push({ command, args, ...options })
      const { cwd } = options
      if (args[0] === 'test' || args[0] === 'test:session') {
        options.onOutput?.('Tests  1 passed (1)\n')
      }
      if (args[0] === 'install') {
        write(join(cwd, 'node_modules/.modules.yaml'), 'installed\n')
        if (!args.includes('--frozen-lockfile') || !existsSync(join(cwd, 'pnpm-lock.yaml'))) {
          write(join(cwd, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n# regenerated\n")
        }
      }
      if (args.includes('generate:key')) write(join(cwd, '.env.example'), 'APP_KEY=rewritten\n')
      if (args.includes('migration:run')) {
        write(join(cwd, 'tmp/db.sqlite3'), 'sqlite')
        write(join(cwd, 'database/schema.ts'), 'export class RegeneratedSchema {}\n')
      }
    },
    async read(command, args, options) {
      calls.push({ command, args, ...options })
      return outputs[[command, ...args].join(' ')] ?? { status: 0, stdout: '' }
    },
    async stopRunning() {
      stopped.push('running commands')
    },
    start(command, args) {
      started.push([command, ...args].join(' '))
      return {
        exited: new Promise(() => {}),
        async stop() {
          stopped.push([command, ...args].join(' '))
        },
      }
    },
  }
  return { runner, calls, started, stopped }
}
