import Page from '~/components/page'
import { LayoutGrid } from 'lucide-react'
import AppLayout from '~/layouts/app'
import VerifyEmailNotice from '~/components/verify_email_notice'

/** Shows the account dashboard and verification status. */
export default function Dashboard() {
  return (
    <Page title="Dashboard" hideTitle>
      <VerifyEmailNotice />
      <div className="empty">
        <div className="empty__mark">
          <LayoutGrid size={22} />
        </div>
        <h1>Your dashboard is ready</h1>
      </div>
    </Page>
  )
}

Dashboard.layout = [AppLayout]
