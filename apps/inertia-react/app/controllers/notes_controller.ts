import type { HttpContext } from '@adonisjs/core/http'
import db from '@adonisjs/lucid/services/db'
import { requestDeduplicator, type Operation } from '@kevinjohn/adonisjs-request-deduplication'
import { createNoteValidator } from '#validators/note'

const createNote: Operation<{ body: string }, undefined, { noteId: number }> = {
  name: 'notes.create',
  replayVisibility: 'covered-by-access',
  authorizeAccess: async ({ trx, actorId }) => {
    const user = await trx.from('users').where('id', actorId).first()
    if (!user) throw new Error('User no longer exists')
  },
  work: async ({ trx, actorId, payload }) => {
    const [inserted] = await trx
      .table('notes')
      .insert({ user_id: actorId, body: payload.body })
      .returning('id')
    // Lucid returns the last inserted ID on SQLite and a row on PostgreSQL.
    return { noteId: typeof inserted === 'number' ? inserted : inserted.id }
  },
}

export default class NotesController {
  async index({ auth, request, inertia }: HttpContext) {
    const user = auth.use('web').getUserOrFail()
    const notes = await db.from('notes').where('user_id', user.id).select('id', 'body')
    return inertia.render('notes', {
      csrfToken: request.csrfToken,
      notes,
    })
  }

  async store({ auth, request, response }: HttpContext) {
    const user = auth.use('web').getUserOrFail()
    const [validationError, note] = await request.tryValidateUsing(createNoteValidator, {
      data: {
        body: request.input('body'),
        commandId: request.input('commandId'),
        requestKey: request.input('requestKey'),
      },
    })
    if (validationError) {
      return response.badRequest({ error: 'body, commandId, and requestKey are required strings' })
    }
    const { body, commandId, requestKey } = note
    const result = await requestDeduplicator.execute(db.connection(), createNote, {
      actorId: String(user.id),
      scopeId: String(user.id),
      payload: { body },
      requestIdentity: { commandId, requestKey },
    })
    return response.created(result)
  }
}
