import { SandboxError } from './errors.ts'

export function parsePort(value: string | undefined, flag: string): number | undefined {
  if (value === undefined) return undefined
  if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
    throw new SandboxError(`${flag} must be a TCP port between 1 and 65535`)
  }
  return Number(value)
}
