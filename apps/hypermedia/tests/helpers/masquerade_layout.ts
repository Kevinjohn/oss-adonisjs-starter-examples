import type { BasePage } from '@japa/browser-client'

type Page = BasePage['page']
type Locator = ReturnType<Page['locator']>

export async function checkDashboardFocus(page: Page, bar: Locator) {
  await page.setViewportSize({ width: 375, height: 390 })
  await page.getByRole('link', { name: 'Change password' }).focus()
  await page.keyboard.press('Tab')
  const link = page.getByRole('link', { name: 'Change email' })
  const box = await link.boundingBox()
  const dock = await bar.boundingBox()
  if (
    !(await link.evaluate((el) => el.matches(':focus'))) ||
    !box ||
    !dock ||
    box.y < 0 ||
    box.y + box.height > dock.y
  ) {
    throw new Error(
      `Change email must receive focus above the dock: ${JSON.stringify({ box, dock })}`
    )
  }
}

export async function checkOperatorLayouts(page: Page, bar: Locator, kind: 'default' | 'custom') {
  const selectors =
    kind === 'custom'
      ? {
          left: '.masquerade-dock__left',
          identity: '.masquerade-dock__identity',
          target: '.masquerade-dock__target',
          route: '.masquerade-dock__badge--route',
          exit: '.masquerade-dock__exit',
          noStop: '.masquerade-dock__no-stop',
        }
      : {
          left: '.mb-left',
          identity: '.mb-message',
          target: '.mb-target',
          route: '.mb-route-badge',
          exit: '.mb-exit',
          noStop: '.mb-no-stop',
        }
  for (const width of [320, 375, 641, 675]) {
    await page.setViewportSize({ width, height: 568 })
    for (const label of ['Account #2', 'Account #123']) {
      for (const showStop of [true, false]) {
        await bar.evaluate(
          (aside, opts) => {
            const { selectors: css, width: viewport, label: sample, showStop: stop } = opts
            const target = aside.querySelector(css.target)!
            const form = aside.querySelector('form')!
            const text = target.textContent
            const url = aside.getAttribute('data-stop-url')!
            const action = form.getAttribute('action')!
            try {
              target.textContent = sample
              if (!stop) {
                aside.setAttribute('data-stop-url', '')
                form.setAttribute('action', '')
              }
              const left = aside.querySelector(css.left)!.getBoundingClientRect()
              for (const selector of [css.identity, css.route, stop ? css.exit : css.noStop]) {
                const el = aside.querySelector(selector)!
                const rect = el.getBoundingClientRect()
                const clipped = selector === css.identity || selector === css.route
                const min = clipped ? Math.max(0, left.left) : 0
                const max = clipped ? Math.min(viewport, left.right) : viewport
                if (
                  rect.width <= 0 ||
                  rect.height <= 0 ||
                  rect.left < min - 1 ||
                  rect.right > max + 1 ||
                  rect.top < 0 ||
                  rect.bottom > 568 ||
                  el.scrollWidth > el.clientWidth + 1
                ) {
                  throw new Error(
                    `${selector} hidden or clipped at ${viewport}px for ${sample}, stop=${stop}: ${JSON.stringify(rect)}`
                  )
                }
              }
            } finally {
              target.textContent = text
              aside.setAttribute('data-stop-url', url)
              form.setAttribute('action', action)
            }
          },
          { selectors, width, label, showStop }
        )
      }
    }
  }
}
