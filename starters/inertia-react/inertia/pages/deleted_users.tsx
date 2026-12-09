import { Form } from '@adonisjs/inertia/react'
import Page from '~/components/page'
import AppLayout from '~/layouts/app'

/** Renders the deleted accounts, each with a form that restores it. */
export default function DeletedUsers({
  users,
}: {
  users: { id: number; email: string; deletedAt: string }[]
}) {
  return (
    <Page title="Deleted accounts">
      {users.length === 0 ? (
        <p>No account is deleted.</p>
      ) : (
        <ul>
          {users.map((user) => (
            <li key={user.id}>
              {user.email}, deleted {user.deletedAt}
              <Form route="user_restorations.store" routeParams={{ id: user.id }}>
                {({ processing }) => (
                  <button type="submit" className="btn btn--primary" disabled={processing}>
                    Restore {user.email}
                  </button>
                )}
              </Form>
            </li>
          ))}
        </ul>
      )}
    </Page>
  )
}

DeletedUsers.layout = [AppLayout]
