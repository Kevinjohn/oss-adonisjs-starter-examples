/* eslint-disable @unicorn/no-await-expression-member -- Keep raw response assertions beside their requests. */
import { createHash, randomBytes } from 'node:crypto'
import { appendFileSync } from 'node:fs'
import { test } from '@japa/runner'
import type { Assert } from '@japa/assert'
import { Session } from '@adonisjs/session'
import logger from '@adonisjs/core/services/logger'
import db from '@adonisjs/lucid/services/db'
import { UserFactory } from '#database/factories/user_factory'
import User from '#models/user'
import { setupAccountDatabase } from '../helpers/account_database.js'
import { notifyOverrides } from '#config/account_kit'

const origin = process.env.APP_URL!
const password = 'CorrectedPassword123!'
const families = ['reset-password', 'verify-email', 'confirm-email'] as const
type Family = (typeof families)[number]

const form = { password, passwordConfirmation: password }

test.group('standalone Vue proof response boundary', (group) => {
  /** Real HTTP session: manual redirects expose the original token-bearing response. */
  class ProofSession {
    private cookies = new Map<string, string>()
    private version?: string

    constructor(private inertia: boolean) {}

    async request(
      path: string,
      options: {
        form?: Record<string, string>
        malformed?: boolean
        csrf?: boolean
        referer?: string
      } = {}
    ) {
      const post = options.form !== undefined || options.malformed
      const headers = new Headers({
        accept: 'text/html',
        cookie: [...this.cookies].map(([key, value]) => `${key}=${value}`).join('; '),
      })
      if (this.inertia) {
        headers.set('x-inertia', 'true')
        if (this.version) headers.set('x-inertia-version', this.version)
      }
      if (post) {
        headers.set(
          'content-type',
          options.malformed ? 'application/json' : 'application/x-www-form-urlencoded'
        )
        if (options.csrf !== false) {
          headers.set('x-xsrf-token', decodeURIComponent(this.cookies.get('XSRF-TOKEN') ?? ''))
        }
      }
      if (options.referer) headers.set('referer', options.referer)
      const response = await fetch(new URL(path, origin), {
        method: post ? 'POST' : 'GET',
        headers,
        body: options.malformed
          ? '{"broken":'
          : options.form
            ? new URLSearchParams(options.form)
            : undefined,
        redirect: 'manual',
      })
      for (const cookie of response.headers.getSetCookie()) {
        const [name, value] = cookie.split(';')[0].split('=', 2)
        this.cookies.set(name, value ?? '')
      }
      if (process.env.PROOF_HEADER_EVIDENCE) {
        appendFileSync(
          process.env.PROOF_HEADER_EVIDENCE,
          JSON.stringify({
            method: post ? 'POST' : 'GET',
            path,
            inertia: this.inertia,
            status: response.status,
            headers: Object.fromEntries(
              ['cache-control', 'referrer-policy', 'location', 'content-type'].map((name) => [
                name,
                response.headers.get(name),
              ])
            ),
          }) + '\n'
        )
      }
      return response
    }

    async prime() {
      const response = await this.request('/')
      if (this.inertia) this.version = ((await response.json()) as { version: string }).version
    }
  }

  async function proofFor(family: Family, expired = false) {
    const token = randomBytes(40).toString('base64url')
    const email = `${family}@example.test`
    const user = await User.create({
      fullName: 'Proof Owner',
      email,
      password: 'OldPass123!',
      unverifiedEmail:
        family === 'verify-email'
          ? email
          : family === 'confirm-email'
            ? 'changed@example.test'
            : null,
    })
    const hash = createHash('sha256').update(token).digest('hex')
    const table =
      family === 'reset-password' ? 'password_reset_tokens' : 'email_verification_tokens'
    const now = new Date()
    await db.table(table).insert({
      tokenable_id: user.id,
      email: family === 'confirm-email' ? 'changed@example.test' : email,
      ...(family === 'reset-password'
        ? {}
        : {
            current_email: email,
            purpose: family === 'confirm-email' ? 'email_change' : 'activation',
          }),
      hash,
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + (expired ? -1000 : 3600000)).toISOString(),
    })
    return { user, token, hash, table, path: `/${family}/${token}` }
  }

  function protectedResponse(assert: Assert, response: Response) {
    assert.equal(response.headers.get('cache-control'), 'no-store')
    assert.equal(response.headers.get('referrer-policy'), 'no-referrer')
  }

  async function destination(
    assert: Assert,
    session: ProofSession,
    response: Response,
    expected: string
  ) {
    assert.include([302, 303], response.status)
    const location = response.headers.get('location')!
    assert.equal(new URL(location, origin).origin, origin)
    assert.equal(new URL(location, origin).pathname, expected)
    assert.equal(new URL(location, origin).search, '')
    const followed = await session.request(expected)
    assert.equal(followed.status, 200)
    if (/^\/(reset-password|verify-email|confirm-email)\//.test(expected))
      protectedResponse(assert, followed)
    return followed
  }

  /** Observe the data real session middleware commits; restore even when a request fails. */
  async function capturedFlashes<T>(operation: () => Promise<T>) {
    const committing = Session.prototype as unknown as { commit: (this: Session) => Promise<void> }
    const previous = committing.commit
    const flashes: string[] = []
    committing.commit = async function () {
      const feedback = JSON.stringify(this.responseFlashMessages.all())
      await previous.call(this)
      flashes.push(feedback)
    }
    try {
      return { result: await operation(), flashes }
    } finally {
      committing.commit = previous
    }
  }

  function safeCapturedFeedback(
    assert: Assert,
    flashes: string[],
    expected: string,
    secrets: string[]
  ) {
    assert.isNotEmpty(flashes)
    const persisted = flashes.join()
    assert.include(persisted, expected)
    assert.notInclude(persisted, '"input"')
    for (const secret of secrets) assert.notInclude(persisted, secret)
  }

  /** Capture the real Pino destination while preserving normal application logging. */
  async function capturedApplicationLogs<T>(operation: () => Promise<T>) {
    const pino = logger.use('app').pino
    const streamKey = Object.getOwnPropertySymbols(pino).find(
      (symbol) => symbol.description === 'pino.stream'
    )
    if (!streamKey) throw new Error('The application logger has no Pino destination stream')
    const stream = (pino as unknown as Record<symbol, unknown>)[streamKey] as {
      write: (chunk: string | Uint8Array, ...args: unknown[]) => boolean
    }
    const previous = stream.write
    const records: string[] = []
    stream.write = function (chunk, ...args) {
      records.push(typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString())
      return previous.call(this, chunk, ...args)
    }
    try {
      return { result: await operation(), records }
    } finally {
      stream.write = previous
    }
  }

  group.each.setup(setupAccountDatabase)

  for (const family of families) {
    test(`${family}: the application logger does not record proof tokens across get and post`, async ({
      assert,
    }) => {
      const proof = await proofFor(family)
      const session = new ProofSession(false)
      await session.prime()
      const observed = await capturedApplicationLogs(async () => {
        logger.use('app').error({ event: 'proof_log_capture_control' }, 'proof log capture control')
        const read = await session.request(proof.path)
        assert.equal(read.status, 200)
        protectedResponse(assert, read)
        const completed = await session.request(proof.path, { form })
        protectedResponse(assert, completed)
        assert.include([302, 303], completed.status)
        const replayed = await session.request(proof.path, { form })
        protectedResponse(assert, replayed)
        assert.include([302, 303], replayed.status)
      })
      const logs = observed.records.join('')
      assert.include(logs, 'proof_log_capture_control')
      assert.notInclude(logs, proof.token)
    })

    for (const inertia of [false, true]) {
      const representation = inertia ? 'Inertia' : 'HTML'
      const fallback = family === 'reset-password' ? '/forgot-password' : '/login'

      test(`${family} ${representation}: valid GET, successful POST and consumed recovery`, async ({
        assert,
        db: dbAssert,
      }) => {
        const proof = await proofFor(family)
        const session = new ProofSession(inertia)
        await session.prime()
        const read = await session.request(proof.path)
        assert.equal(read.status, 200)
        protectedResponse(assert, read)
        await dbAssert.assertHas(proof.table, { hash: proof.hash })
        if (inertia)
          assert.equal(((await read.json()) as { props: { valid: boolean } }).props.valid, true)
        else assert.include(await read.text(), '"valid":true')
        const complete = await session.request(`${proof.path}?token=${proof.token}`, { form })
        protectedResponse(assert, complete)
        const signedOut = await destination(assert, session, complete, '/login')
        const signedOutBody = await signedOut.text()
        assert.notInclude(signedOutBody, proof.token)
        assert.notInclude(signedOutBody, password)
        await dbAssert.assertMissing(proof.table, { hash: proof.hash })
        if (family === 'confirm-email')
          assert.equal((await User.findOrFail(proof.user.id)).email, 'changed@example.test')
        else
          assert.equal((await User.verifyCredentials(proof.user.email, password)).id, proof.user.id)
        const consumed = await session.request(proof.path)
        assert.equal(consumed.status, 200)
        protectedResponse(assert, consumed)
        if (inertia)
          assert.equal(
            ((await consumed.json()) as { props: { valid: boolean } }).props.valid,
            false
          )
        const replay = await session.request(proof.path, { form })
        protectedResponse(assert, replay)
        const replayed = await destination(assert, session, replay, fallback)
        assert.include(await replayed.text(), 'This link is invalid')
      })

      for (const expired of [false, true]) {
        test(`${family} ${representation}: ${expired ? 'expired' : 'malformed'} GET and POST`, async ({
          assert,
          db: dbAssert,
        }) => {
          const proof = await proofFor(family, expired)
          const path = expired ? proof.path : `/${family}/not-a-proof`
          const session = new ProofSession(inertia)
          await session.prime()
          const read = await session.request(path)
          protectedResponse(assert, read)
          assert.equal(read.status, 200)
          if (inertia)
            assert.equal(((await read.json()) as { props: { valid: boolean } }).props.valid, false)
          else assert.include(await read.text(), '"valid":false')
          const failed = await session.request(`${path}?token=${proof.token}`, {
            form,
            referer: 'https://untrusted.example/steal',
          })
          protectedResponse(assert, failed)
          const followed = await destination(assert, session, failed, fallback)
          const feedback = await followed.text()
          assert.include(feedback, 'This link is invalid')
          assert.notInclude(feedback, proof.token)
          await dbAssert.assertHas(proof.table, { hash: proof.hash })
        })
      }

      for (const variant of ['encoded', 'trailing-slash', 'encoded-separator'] as const) {
        test(`${family} ${representation}: ${variant} canonical recovery`, async ({
          assert,
          db: dbAssert,
        }) => {
          const proof = await proofFor(family)
          const session = new ProofSession(inertia)
          await session.prime()
          const encodedToken = `%${proof.token.charCodeAt(0).toString(16)}${proof.token.slice(1)}`
          const path =
            variant === 'encoded'
              ? `/${family}/${encodedToken}`
              : variant === 'trailing-slash'
                ? `${proof.path}/`
                : `/${family}/${proof.token}%2Fextra`
          const rejected = await session.request(`${path}?token=${proof.token}`, {
            form,
            csrf: false,
            referer: 'https://untrusted.example/steal',
          })
          protectedResponse(assert, rejected)
          const recovered = await destination(
            assert,
            session,
            rejected,
            variant === 'encoded-separator' ? fallback : proof.path
          )
          const feedback = await recovered.text()
          assert.include(feedback, 'The form expired.')
          assert.notInclude(feedback, password)
          await dbAssert.assertHas(proof.table, { hash: proof.hash })
        })
      }

      test(`${family} ${representation}: invalid proof CSRF rejection uses fixed recovery`, async ({
        assert,
      }) => {
        const session = new ProofSession(inertia)
        await session.prime()
        const rejected = await session.request(`/${family}/not-a-proof`, {
          form,
          csrf: false,
          referer: 'https://untrusted.example/steal',
        })
        protectedResponse(assert, rejected)
        const recovered = await destination(assert, session, rejected, fallback)
        const feedback = await recovered.text()
        assert.include(feedback, 'The form expired.')
        assert.notInclude(feedback, password)
      })

      test(`${family} ${representation}: genuine malformed body rejection precedes CSRF`, async ({
        assert,
        db: dbAssert,
      }) => {
        const proof = await proofFor(family)
        const session = new ProofSession(inertia)
        await session.prime()
        const rejected = await session.request(proof.path, { malformed: true, csrf: false })
        assert.equal(rejected.status, 400)
        protectedResponse(assert, rejected)
        assert.isNull(rejected.headers.get('location'))
        const retried = await session.request(proof.path)
        assert.equal(retried.status, 200)
        protectedResponse(assert, retried)
        await dbAssert.assertHas(proof.table, { hash: proof.hash })
      })

      for (const referer of [undefined, 'https://untrusted.example/steal']) {
        test(`${family} ${representation}: genuine CSRF recovery with ${referer ? 'hostile' : 'absent'} Referer`, async ({
          assert,
          db: dbAssert,
        }) => {
          const proof = await proofFor(family)
          const session = new ProofSession(inertia)
          await session.prime()
          const rejected = await session.request(`${proof.path}?token=${proof.token}`, {
            form,
            csrf: false,
            referer,
          })
          protectedResponse(assert, rejected)
          const recovered = await destination(assert, session, rejected, proof.path)
          const feedback = await recovered.text()
          assert.include(feedback, 'The form expired.')
          assert.notInclude(feedback, password)
          await dbAssert.assertHas(proof.table, { hash: proof.hash })
          const corrected = await session.request(proof.path, { form })
          protectedResponse(assert, corrected)
          await destination(assert, session, corrected, '/login')
          await dbAssert.assertMissing(proof.table, { hash: proof.hash })
          if (family === 'confirm-email')
            assert.equal((await User.findOrFail(proof.user.id)).email, 'changed@example.test')
          else
            assert.equal(
              (await User.verifyCredentials(proof.user.email, password)).id,
              proof.user.id
            )
        })
      }

      if (family !== 'confirm-email') {
        for (const state of ['malformed', 'expired', 'consumed'] as const) {
          test(`${family} ${representation}: ${state} proof validation has visible renewal feedback`, async ({
            assert,
            db: dbAssert,
          }) => {
            const proof = await proofFor(family, state === 'expired')
            if (state === 'consumed') await db.from(proof.table).where('hash', proof.hash).delete()
            const path = state === 'malformed' ? `/${family}/not-a-proof` : proof.path
            const before = await db.from('users').where('id', proof.user.id).first()
            const session = new ProofSession(inertia)
            await session.prime()
            const observed = await capturedFlashes(() =>
              session.request(`${path}?token=${proof.token}`, {
                form: { password, passwordConfirmation: 'MismatchedSecret123!' },
                referer: 'https://untrusted.example/steal',
              })
            )
            const rejected = observed.result
            assert.include(observed.flashes.join(), 'passwordConfirmation')
            protectedResponse(assert, rejected)
            safeCapturedFeedback(assert, observed.flashes, 'This link is invalid or has expired.', [
              proof.token,
              password,
              'MismatchedSecret123!',
            ])
            const recovered = await destination(assert, session, rejected, fallback)
            const feedback = await recovered.text()
            assert.include(feedback, 'This link is invalid or has expired.')
            for (const secret of [proof.token, password, 'MismatchedSecret123!'])
              assert.notInclude(feedback, secret)
            assert.deepEqual(await db.from('users').where('id', proof.user.id).first(), before)
            if (state === 'consumed')
              await dbAssert.assertMissing(proof.table, { hash: proof.hash })
            else await dbAssert.assertHas(proof.table, { hash: proof.hash })
          })
        }

        for (const referer of [undefined, 'https://untrusted.example/steal']) {
          test(`${family} ${representation}: validation and correction with ${referer ? 'hostile' : 'absent'} Referer`, async ({
            assert,
            db: dbAssert,
          }) => {
            const proof = await proofFor(family)
            const session = new ProofSession(inertia)
            await session.prime()
            const rejected = await session.request(`${proof.path}?token=${proof.token}`, {
              form: { password, passwordConfirmation: 'MismatchedSecret123!' },
              referer,
            })
            protectedResponse(assert, rejected)
            const recovered = await destination(assert, session, rejected, proof.path)
            const feedback = await recovered.text()
            assert.include(feedback, 'passwordConfirmation')
            assert.notInclude(feedback, 'This link is invalid or has expired.')
            assert.notInclude(feedback, password)
            assert.notInclude(feedback, 'MismatchedSecret123!')
            await dbAssert.assertHas(proof.table, { hash: proof.hash })
            const corrected = await session.request(proof.path, { form })
            protectedResponse(assert, corrected)
            await destination(assert, session, corrected, '/login')
            assert.equal(
              (await User.verifyCredentials(proof.user.email, password)).id,
              proof.user.id
            )
          })
        }
      }
    }
  }

  for (const recoveryFamily of ['reset-password', 'verify-email'] as const) {
    test(`${recoveryFamily}: expired validation renders renewal feedback in the browser`, async ({
      visit,
      assert,
      db: dbAssert,
    }) => {
      const proof = await proofFor(recoveryFamily)

      const page = await visit(proof.path)
      await db
        .from(proof.table)
        .where('hash', proof.hash)
        .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      await page
        .getByLabel(recoveryFamily === 'reset-password' ? 'New password' : 'Password', {
          exact: true,
        })
        .fill(password)
      await page
        .getByLabel(
          recoveryFamily === 'reset-password' ? 'Confirm new password' : 'Confirm password'
        )
        .fill('MismatchedSecret123!')
      await page
        .getByRole('button', {
          name: recoveryFamily === 'reset-password' ? 'Reset password' : 'Confirm email',
          exact: true,
        })
        .click()
      await page.waitForURL(recoveryFamily === 'reset-password' ? '**/forgot-password' : '**/login')
      await page
        .getByText('This link is invalid or has expired.', { exact: true })
        .waitFor({ state: 'visible' })
      assert.equal(new URL(page.url()).search, '')
      assert.equal(
        (await User.verifyCredentials(proof.user.email, 'OldPass123!')).id,
        proof.user.id
      )
      await dbAssert.assertHas(proof.table, { hash: proof.hash })
    })
  }

  test('invitation: the application logger does not record proof tokens across get and post', async ({
    assert,
  }) => {
    const token = randomBytes(40).toString('base64url')
    const path = `/invitation/${token}`
    const session = new ProofSession(false)
    await session.prime()
    const observed = await capturedApplicationLogs(async () => {
      logger
        .use('app')
        .error({ event: 'invitation_log_capture_control' }, 'invitation log capture control')
      const read = await session.request(path)
      assert.equal(read.status, 200)
      protectedResponse(assert, read)
      const failed = await session.request(path, {
        form: { fullName: 'Invited User', password, passwordConfirmation: password },
      })
      protectedResponse(assert, failed)
      assert.include([302, 303], failed.status)
      assert.equal(new URL(failed.headers.get('location')!, origin).pathname, '/login')
    })
    const logs = observed.records.join('')
    assert.include(logs, 'invitation_log_capture_control')
    assert.notInclude(logs, token)
  })

  test('password reset delivery uses a path token without a fragment', async ({
    assert,
    cleanup,
  }) => {
    const owner = await UserFactory.merge({
      fullName: 'Delivered Proof Owner',
      email: 'delivered-proof@example.test',
      password: 'OldPass123!',
    }).create()
    const notifications = notifyOverrides
    const original = notifications.passwordResetProvision
    let actionUrl: string | undefined
    notifications.passwordResetProvision = async (_user, url) => {
      actionUrl = url
    }
    cleanup(() => {
      notifications.passwordResetProvision = original
    })

    const session = new ProofSession(false)
    await session.prime()
    const page = await session.request('/forgot-password')
    assert.equal(page.status, 200)
    const requested = await session.request('/forgot-password', { form: { email: owner.email } })
    assert.include([302, 303], requested.status)
    assert.isString(actionUrl)
    const deliveredUrl = new URL(actionUrl!)
    assert.equal(deliveredUrl.hash, '')
    assert.match(deliveredUrl.pathname, /^\/reset-password\/[^/]+$/)
  })

  for (const family of families) {
    test(`${family}: browser correction, identity and same-origin referrer protection`, async ({
      visit,
      assert,
    }) => {
      const proof = await proofFor(family)
      const other = await User.create({
        fullName: 'Other Browser User',
        email: 'other@example.test',
        password: 'OldPass123!',
      })
      const page = await visit('/login')
      await page.getByLabel('Email').fill(other.email)
      await page.getByLabel('Password').fill('OldPass123!')
      await page.getByRole('button', { name: 'Sign in' }).click()
      await page.waitForURL('**/dashboard')
      const response = await page.goto(new URL(proof.path, origin).href)
      assert.equal(response!.headers()['cache-control'], 'no-store')
      assert.equal(response!.headers()['referrer-policy'], 'no-referrer')
      const followOn = page.waitForRequest(
        (request) => new URL(request.url()).pathname === '/dashboard'
      )
      const current = await page.evaluate(async () => {
        const dashboard = await fetch('/dashboard', { headers: { 'x-inertia': 'true' } })
        return (await dashboard.json()) as { props: { user: { id: number } } }
      })
      assert.equal(current.props.user.id, other.id)
      const referrer = (await followOn).headers()['referer']
      assert.equal(referrer ?? '', '')
      if (process.env.PROOF_HEADER_EVIDENCE)
        appendFileSync(
          process.env.PROOF_HEADER_EVIDENCE,
          JSON.stringify({
            browser: true,
            family,
            referrer: referrer ?? null,
            existingUserId: current.props.user.id,
            proofOwnerId: proof.user.id,
          }) + '\n'
        )
      assert.equal((await User.findOrFail(other.id)).email, other.email)
      if (family !== 'confirm-email') {
        const passwordLabel = family === 'reset-password' ? 'New password' : 'Password'
        const confirmationLabel =
          family === 'reset-password' ? 'Confirm new password' : 'Confirm password'
        const button = family === 'reset-password' ? 'Reset password' : 'Confirm email'
        await page.getByLabel(passwordLabel, { exact: true }).fill(password)
        await page.getByLabel(confirmationLabel).fill('MismatchedSecret123!')
        const invalidResponse = page.waitForResponse(
          (candidate) =>
            candidate.request().method() === 'POST' &&
            new URL(candidate.url()).pathname === proof.path
        )
        await page.getByRole('button', { name: button, exact: true }).click()
        const invalid = await invalidResponse
        assert.include([302, 303], invalid.status())
        assert.equal(invalid.headers()['referrer-policy'], 'no-referrer')
        assert.equal(invalid.headers()['cache-control'], 'no-store')
        await page.locator('#passwordConfirmation[aria-invalid="true"]').waitFor()
        assert.equal(new URL(page.url()).pathname, proof.path)
        assert.equal(await page.getByLabel(passwordLabel, { exact: true }).inputValue(), '')
        assert.equal(await page.getByLabel(confirmationLabel).inputValue(), '')
        await page.getByLabel(passwordLabel, { exact: true }).fill(password)
        await page.getByLabel(confirmationLabel).fill(password)
        await page.getByRole('button', { name: button, exact: true }).click()
      } else {
        await page.getByRole('button', { name: 'Confirm email change', exact: true }).click()
      }
      await page.waitForURL('**/login')
      await page.goto(new URL('/dashboard', origin).href)
      await page.waitForURL('**/login')
      assert.equal((await User.verifyCredentials(other.email, 'OldPass123!')).id, other.id)
    })
  }
})
