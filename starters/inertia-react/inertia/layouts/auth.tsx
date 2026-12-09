import Logo from '~/components/logo'
import { type ReactNode } from 'react'
import FlashToasts from '~/components/flash_toasts'
import ThemeToggle from '~/components/theme_toggle'

/** Displays the signed-out pages alongside the theme control. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <main className="auth">
        <div className="auth__form-col">
          <Logo size={28} />
          <div className="auth__form-wrap">{children}</div>
          <div style={{ height: 20 }} />
        </div>

        <aside className="auth__aside">
          <div className="auth__aside-top">
            <ThemeToggle />
          </div>

          <p className="auth__quote">
            Auth, kept intentionally minimal so you can build it your way.
          </p>
        </aside>
      </main>
      <FlashToasts />
    </>
  )
}
