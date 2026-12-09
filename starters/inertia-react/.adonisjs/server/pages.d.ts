import '@adonisjs/inertia/types'

import type React from 'react'
import type { Prettify } from '@adonisjs/core/types/common'

type ExtractProps<T> =
  T extends React.FC<infer Props>
    ? Prettify<Omit<Props, 'children'>>
    : T extends React.Component<infer Props>
      ? Prettify<Omit<Props, 'children'>>
      : never

declare module '@adonisjs/inertia/types' {
  export interface InertiaPages {
    'account': ExtractProps<(typeof import('../../inertia/pages/account.tsx'))['default']>
    'account/delete': ExtractProps<(typeof import('../../inertia/pages/account/delete.tsx'))['default']>
    'auth/accept_invitation': ExtractProps<(typeof import('../../inertia/pages/auth/accept_invitation.tsx'))['default']>
    'auth/confirm_email_change': ExtractProps<(typeof import('../../inertia/pages/auth/confirm_email_change.tsx'))['default']>
    'auth/forgot_password': ExtractProps<(typeof import('../../inertia/pages/auth/forgot_password.tsx'))['default']>
    'auth/login': ExtractProps<(typeof import('../../inertia/pages/auth/login.tsx'))['default']>
    'auth/reset_password': ExtractProps<(typeof import('../../inertia/pages/auth/reset_password.tsx'))['default']>
    'auth/signup': ExtractProps<(typeof import('../../inertia/pages/auth/signup.tsx'))['default']>
    'auth/verify_email': ExtractProps<(typeof import('../../inertia/pages/auth/verify_email.tsx'))['default']>
    'dashboard': ExtractProps<(typeof import('../../inertia/pages/dashboard.tsx'))['default']>
    'deleted_users': ExtractProps<(typeof import('../../inertia/pages/deleted_users.tsx'))['default']>
    'errors/not_found': ExtractProps<(typeof import('../../inertia/pages/errors/not_found.tsx'))['default']>
    'errors/server_error': ExtractProps<(typeof import('../../inertia/pages/errors/server_error.tsx'))['default']>
    'home': ExtractProps<(typeof import('../../inertia/pages/home.tsx'))['default']>
    'masquerade/accounts': ExtractProps<(typeof import('../../inertia/pages/masquerade/accounts.tsx'))['default']>
    'settings/email': ExtractProps<(typeof import('../../inertia/pages/settings/email.tsx'))['default']>
    'settings/password': ExtractProps<(typeof import('../../inertia/pages/settings/password.tsx'))['default']>
    'settings/profile': ExtractProps<(typeof import('../../inertia/pages/settings/profile.tsx'))['default']>
    'teams/index': ExtractProps<(typeof import('../../inertia/pages/teams/index.tsx'))['default']>
    'teams/show': ExtractProps<(typeof import('../../inertia/pages/teams/show.tsx'))['default']>
  }
}
