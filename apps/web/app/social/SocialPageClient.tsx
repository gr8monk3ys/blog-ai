'use client'

import { useToast } from '../../hooks/useToast'
import { useConfirmModal } from '../../hooks/useConfirmModal'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { FilterBar } from '../../components/ui/FilterBar'
import AccountsTab from './components/AccountsTab'
import ScheduleTab from './components/ScheduleTab'
import CampaignsTab from './components/CampaignsTab'
import AnalyticsTab from './components/AnalyticsTab'
import { useUrlSearchParam } from '../../hooks/useUrlSearchParam'

const TABS = [
  { id: 'accounts', label: 'Accounts' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'campaigns', label: 'Campaigns' },
  { id: 'analytics', label: 'Analytics' },
] as const

type TabId = (typeof TABS)[number]['id']

const isTabId = (value: string): value is TabId => TABS.some((tab) => tab.id === value)

export default function SocialPageClient() {
  // ?tab= deep-links the active tab.
  const [activeTab, setActiveTab] = useUrlSearchParam<TabId>('tab', 'accounts', isTabId)
  const { showToast, ToastComponent } = useToast()
  const { confirm, ConfirmModalComponent } = useConfirmModal()

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          title="Social"
          lead="Connect your accounts, schedule posts and see how campaigns do."
        >
          <FilterBar
            label="Social sections"
            className="mt-6"
            options={[...TABS]}
            value={activeTab}
            onChange={setActiveTab}
          />
        </PageTop>
      }
    >
      {activeTab === 'accounts' && <AccountsTab showToast={showToast} confirm={confirm} />}
      {activeTab === 'schedule' && <ScheduleTab showToast={showToast} confirm={confirm} />}
      {activeTab === 'campaigns' && <CampaignsTab showToast={showToast} confirm={confirm} />}
      {activeTab === 'analytics' && <AnalyticsTab />}

      <ToastComponent />
      <ConfirmModalComponent />
    </AppShell>
  )
}
