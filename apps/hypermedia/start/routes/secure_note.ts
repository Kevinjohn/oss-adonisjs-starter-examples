import router from '@adonisjs/core/services/router'
import { controllers } from '#generated/controllers'
import { middleware } from '#start/kernel'

router
  .group(() => {
    router.get('/settings/secure-note', [controllers.SecureNotes, 'edit'])
    router.post('/settings/secure-note/confirm', [controllers.SecureNotes, 'confirm'])
    router.post('/settings/secure-note', [controllers.SecureNotes, 'update'])
  })
  .use([
    middleware.browserWriteOrigin(),
    middleware.accountKitBlocker(),
    middleware.auth({ guards: ['web'] }),
  ])
