import { type ChildProcess, spawn } from 'node:child_process'
import type { Readable } from 'node:stream'
import { setTimeout as delay } from 'node:timers/promises'
import { SandboxError } from './errors.ts'

/** Sets the working directory and environment for a command. */
export interface CommandOptions {
  cwd: string
  env: NodeJS.ProcessEnv
  /** Inherits the controlling terminal for prompts. */
  interactive?: boolean
  /** Receives combined output while retaining the runner's normal logging behavior. */
  onOutput?: (chunk: string) => void
}

/** The exit status and standard output of a finished command. */
export interface CommandOutput {
  status: number | null
  stdout: string
}

/** Exposes the exit result and stop operation for a background command. */
export interface BackgroundProcess {
  /** Resolves with the startup failure or the reason the command exited. */
  exited: Promise<Error>
  stop(): Promise<void>
}

/**
 * Runs app checks and tests. Tests replace it with a fake.
 */
export interface CommandRunner {
  /** Runs to completion; rejects with the command and its full output when it fails. */
  run(command: string, args: string[], options: CommandOptions): Promise<void>
  /** Runs to completion and returns its exit status and standard output, whatever the status. */
  read(command: string, args: string[], options: CommandOptions): Promise<CommandOutput>
  /** Starts a long-running command, such as Vite, in its own process group. */
  start(command: string, args: string[], options: CommandOptions): BackgroundProcess
  /** Stops the commands `run` and `read` are still waiting on, for an interrupted caller. */
  stopRunning(): Promise<void>
}

/**
 * Passed through when set. pnpm derives its store and cache folders from them, so without them a
 * command in a folder installed under a CI runner's `PNPM_HOME` wants to remove `node_modules`;
 * `CI` keeps pnpm from prompting.
 */
const PASSED_THROUGH = [
  'CI',
  'PNPM_HOME',
  'XDG_CACHE_HOME',
  'XDG_CONFIG_HOME',
  'XDG_DATA_HOME',
  'XDG_STATE_HOME',
]

/** Keep package-manager paths and runtime settings without inheriting unrelated shell variables. */
export function createCommandEnvironment(
  extra: Record<string, string | undefined> = {}
): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: process.env.HOME,
    HOST: '127.0.0.1',
    LIMITER_STORE: 'memory',
  }
  for (const key of PASSED_THROUGH) {
    if (process.env[key] !== undefined) env[key] = process.env[key]
  }
  for (const [key, value] of Object.entries(extra)) {
    if (value !== undefined) env[key] = value
  }
  return env
}

/** Resolves when a child exits, even if an inherited output pipe remains open. */
function waitForChildExit(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve()
  return new Promise((resolve) => {
    const finish = () => {
      child.off('exit', finish)
      child.off('error', finish)
      resolve()
    }
    child.once('exit', finish)
    child.once('error', finish)
  })
}

/** Returns false when the recorded group is gone. Other signal failures reach the caller. */
function signalGroup(pid: number, signal: NodeJS.Signals | 0): boolean {
  try {
    process.kill(-pid, signal)
    return true
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ESRCH') return false
    throw error
  }
}

/** Gives a process group time to shut down before terminating the remaining descendants. */
export async function stopCommandGroup(
  pid: number,
  graceMs = 1000,
  signal: NodeJS.Signals = 'SIGTERM'
) {
  if (!signalGroup(pid, signal)) return
  const deadline = performance.now() + graceMs
  while (performance.now() < deadline) {
    if (!signalGroup(pid, 0)) return
    await delay(25)
  }
  signalGroup(pid, 'SIGKILL')
}

/** Give the installer its own foreground job without creating a new terminal session. */
function startTerminalCommand(
  command: string,
  args: string[],
  cwd: string,
  env: NodeJS.ProcessEnv
) {
  const script = [
    'set -m',
    '"$@" <&0 3>&- &',
    'printf "%s\\n" "$!" >&3',
    'exec 3>&-',
    'fg %+ >/dev/null',
  ].join('\n')
  const child = spawn('bash', ['-c', script, 'browser-installer', command, ...args], {
    cwd,
    env,
    stdio: ['inherit', 'inherit', 'inherit', 'pipe'],
  })
  const descriptor = child.stdio[3] as Readable
  const group = new Promise<number | undefined>((resolve) => {
    let output = ''
    descriptor.setEncoding('utf8')
    descriptor.on('data', (chunk: string) => (output += chunk))
    descriptor.once('end', () =>
      resolve(/^[1-9]\d*$/.test(output.trim()) ? Number(output) : undefined)
    )
    descriptor.once('error', () => resolve(undefined))
    child.once('error', () => resolve(undefined))
  })
  return { child, group }
}

/**
 * The real runner. With `stream`, output goes to this process's output as it arrives; otherwise it
 * is collected and shown only when the command fails.
 */
export function processRunner(options: {
  stream: boolean
  commandGroups?: boolean
}): CommandRunner {
  const running = new Map<ChildProcess, number | Promise<number | undefined> | undefined>()
  const track = <Child extends ChildProcess>(
    child: Child,
    group: number | Promise<number | undefined> | undefined
  ) => {
    running.set(child, group)
    child.once('close', () => running.delete(child))
    child.once('error', () => running.delete(child))
    return child
  }
  return {
    async stopRunning() {
      await Promise.all(
        [...running].map(async ([child, group]) => {
          const exited = waitForChildExit(child)
          const groupId = await group
          if (groupId !== undefined) {
            await stopCommandGroup(groupId)
            await Promise.race([exited, delay(1000, undefined, { ref: false })])
          } else if (child.exitCode === null && child.signalCode === null) {
            // Other callers retain direct-child signaling and their existing TTY behavior.
            child.kill('SIGTERM')
            if (
              !(await Promise.race([exited.then(() => true), delay(5000, false, { ref: false })]))
            ) {
              child.kill('SIGKILL')
              await Promise.race([exited, delay(1000, undefined, { ref: false })])
            }
          }
          // A descendant can inherit the pipes and keep `close` pending after the direct child exits.
          child.stdout?.destroy()
          child.stderr?.destroy()
        })
      )
    },
    run(command, args, { cwd, env, onOutput, interactive }) {
      const shown = [command, ...args].join(' ')
      return new Promise((resolve, reject) => {
        const terminal = interactive && process.platform !== 'win32' && process.stdin.isTTY
        const detached = interactive
          ? process.platform !== 'win32' && !terminal
          : options.commandGroups
        const pipe = !interactive && (detached || onOutput !== undefined || !options.stream)
        let child: ChildProcess
        if (terminal) {
          const job = startTerminalCommand(command, args, cwd, env)
          child = track(job.child, job.group)
        } else {
          const subprocess = spawn(command, args, {
            cwd,
            env,
            detached,
            stdio: pipe ? ['inherit', 'pipe', 'pipe'] : 'inherit',
          })
          child = track(subprocess, detached ? subprocess.pid : undefined)
        }
        const output: Buffer[] = []
        const collect = (destination: NodeJS.WriteStream) => (chunk: Buffer) => {
          if (!options.stream) output.push(chunk)
          if (options.stream) destination.write(chunk)
          onOutput?.(chunk.toString('utf8'))
        }
        child.stdout?.on('data', collect(process.stdout))
        child.stderr?.on('data', collect(process.stderr))
        child.on('error', reject)
        child.on('close', (code) => {
          if (code === 0) return resolve()
          reject(
            new SandboxError(
              `Command failed with exit ${code}: ${shown}\n  in ${cwd}\n${Buffer.concat(output).toString('utf8')}`
            )
          )
        })
      })
    },
    read(command, args, { cwd, env }) {
      return new Promise((resolve, reject) => {
        const subprocess = spawn(command, args, {
          cwd,
          env,
          detached: options.commandGroups,
          stdio: ['ignore', 'pipe', 'pipe'],
        })
        const child = track(subprocess, options.commandGroups ? subprocess.pid : undefined)
        const stdout: Buffer[] = []
        child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk))
        child.stderr.on('data', (chunk: Buffer) => {
          if (options.stream) process.stderr.write(chunk)
        })
        child.on('error', reject)
        child.on('close', (status) =>
          resolve({ status, stdout: Buffer.concat(stdout).toString('utf8') })
        )
      })
    },
    start(command, args, { cwd, env }) {
      const shown = [command, ...args].join(' ')
      const child = spawn(command, args, {
        cwd,
        env,
        detached: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      })
      const output: Buffer[] = []
      child.stdout.on('data', (chunk: Buffer) => {
        if (options.stream) process.stdout.write(chunk)
        output.push(chunk)
      })
      child.stderr.on('data', (chunk: Buffer) => {
        if (options.stream) process.stderr.write(chunk)
        output.push(chunk)
      })
      let closed = false
      const drained = new Promise<void>((resolve) => {
        child.once('close', () => {
          closed = true
          resolve()
        })
      })
      const exited = new Promise<Error>((resolve) => {
        child.once('error', resolve)
        child.once('exit', (code, signal) => {
          // Let ordinary stderr drain briefly without waiting on a descendant's inherited pipe.
          void Promise.race([drained, delay(100, undefined, { ref: false })]).then(() =>
            resolve(
              new SandboxError(
                `Background command exited (${signal ?? code}): ${shown}\n  in ${cwd}\n${Buffer.concat(output).toString('utf8')}`
              )
            )
          )
        })
      })
      return {
        exited,
        async stop() {
          if (closed || child.pid === undefined) return
          try {
            if (!signalGroup(child.pid, 'SIGTERM')) return
            await Promise.race([drained, delay(1000)])
            if (closed) return
            if (!signalGroup(child.pid, 'SIGKILL')) return
            await Promise.race([drained, delay(1000)])
            if (!closed) throw new SandboxError(`Background command did not close: ${shown}`)
          } finally {
            child.stdout.destroy()
            child.stderr.destroy()
            child.unref()
          }
        },
      }
    },
  }
}
