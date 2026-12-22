'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Tab } from '@headlessui/react'
import type { Organization, OrganizationMember, OrganizationInvite } from '../../types/team'
import { apiFetch, API_ENDPOINTS } from '../../lib/api'
import AppShell from '../../components/AppShell'
import { PageTop } from '../../components/PageTop'
import { EmptyState } from '../../components/ui/EmptyState'
import CreateOrgModal from '../../components/team/CreateOrgModal'
import MembersList from '../../components/team/MembersList'
import InviteForm from '../../components/team/InviteForm'
import { formatDisplayDate } from '@/lib/format'

export default function TeamPageClient() {
  const [orgs, setOrgs] = useState<Organization[]>([])
  const [activeOrg, setActiveOrg] = useState<Organization | null>(null)
  const [members, setMembers] = useState<OrganizationMember[]>([])
  const [invites, setInvites] = useState<OrganizationInvite[]>([])
  const [currentUserId, setCurrentUserId] = useState('')
  const [currentUserRole, setCurrentUserRole] = useState<'owner' | 'admin' | 'member' | 'viewer'>('member')
  const [showCreateModal, setShowCreateModal] = useState(false)
  const [loading, setLoading] = useState(true)
  // The organizations API answers 500 until its storage is wired up; say so
  // rather than offer a "New Organization" button that can only fail.
  const [unavailable, setUnavailable] = useState(false)

  const fetchOrgs = useCallback(async () => {
    try {
      const data = await apiFetch<{ success: boolean; data: Organization[] }>(
        API_ENDPOINTS.organizations.list
      )
      if (data.success) {
        setOrgs(data.data)
        if (data.data.length > 0 && !activeOrg) {
          setActiveOrg(data.data[0] ?? null)
        }
      }
    } catch {
      setUnavailable(true)
    } finally {
      setLoading(false)
    }
  }, [activeOrg])

  const fetchOrgDetails = useCallback(async () => {
    if (!activeOrg) return
    try {
      const [membersRes, invitesRes] = await Promise.all([
        apiFetch<{ success: boolean; data: OrganizationMember[]; current_user_id?: string; current_role?: string }>(
          API_ENDPOINTS.organizations.members(activeOrg.id)
        ),
        apiFetch<{ success: boolean; data: OrganizationInvite[] }>(
          API_ENDPOINTS.organizations.invites(activeOrg.id)
        ).catch(() => ({ success: true, data: [] })),
      ])
      if (membersRes.success) {
        setMembers(membersRes.data)
        if (membersRes.current_user_id) setCurrentUserId(membersRes.current_user_id)
        if (membersRes.current_role) setCurrentUserRole(membersRes.current_role as typeof currentUserRole)
      }
      if (invitesRes.success) setInvites(invitesRes.data)
    } catch {
      // Ignore
    }
  }, [activeOrg])

  useEffect(() => { fetchOrgs() }, [fetchOrgs])
  useEffect(() => { fetchOrgDetails() }, [fetchOrgDetails])

  if (loading) {
    return (
      <AppShell board top={<PageTop plain title="Team" />}>
        <div role="status" className="sheet h-64 animate-pulse">
          <span className="sr-only">Loading your team</span>
        </div>
      </AppShell>
    )
  }

  if (unavailable) {
    return (
      <AppShell
        board
        top={
          <PageTop
            plain
            title="Team workspaces aren’t available yet"
            lead="Your drafts, brand voices and history stay in your own account in the meantime."
          />
        }
      >
        <Link href="/generate" className="cta-primary h-12 rounded-xs px-7 text-base">
          Write a draft
        </Link>
      </AppShell>
    )
  }

  const create = (
    <button
      type="button"
      onClick={() => setShowCreateModal(true)}
      className="cta-primary h-11 rounded-xs px-6"
    >
      New organization
    </button>
  )

  return (
    <AppShell
      board
      top={
        <PageTop
          plain
          title="Team"
          lead="Share brand voices and drafts with the people you publish with."
          actions={orgs.length > 0 ? create : undefined}
        />
      }
    >
      {orgs.length === 0 ? (
        <EmptyState title="No organization yet" action={create}>
          Make one, then invite people by email.
        </EmptyState>
      ) : (
        <>
          {orgs.length > 1 && (
            <div className="mb-6 max-w-md">
              <label htmlFor="team-org" className="mb-1 block font-semibold">
                Organization
              </label>
              <select
                id="team-org"
                name="id"
                value={activeOrg?.id || ''}
                onChange={(e) => setActiveOrg(orgs.find((o) => o.id === e.target.value) || null)}
                className="input-field h-11 w-full rounded-xs px-3 text-base"
              >
                {orgs.map((org) => (
                  <option key={org.id} value={org.id}>
                    {org.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeOrg && (
            <Tab.Group>
              <Tab.List className="mb-6 flex flex-wrap gap-1">
                {['Members', 'Invites', 'Settings'].map((tab) => (
                  <Tab
                    key={tab}
                    className="min-h-11 rounded-xs px-3 text-[0.9375rem] font-semibold hover:bg-accent data-[selected]:bg-primary data-[selected]:text-primary-foreground data-[selected]:hover:bg-primary md:min-h-9"
                  >
                    {tab}
                  </Tab>
                ))}
              </Tab.List>
              <Tab.Panels>
                <Tab.Panel>
                  <MembersList
                    orgId={activeOrg.id}
                    members={members}
                    currentUserId={currentUserId}
                    currentUserRole={currentUserRole}
                    onMemberUpdated={fetchOrgDetails}
                  />
                </Tab.Panel>

                <Tab.Panel className="space-y-6">
                  {(currentUserRole === 'owner' || currentUserRole === 'admin') && (
                    <InviteForm orgId={activeOrg.id} onInviteSent={fetchOrgDetails} />
                  )}
                  {invites.length > 0 ? (
                    <ul className="sheet divide-y divide-border">
                      {invites.map((invite) => (
                        <li
                          key={invite.id}
                          className="flex flex-wrap items-baseline justify-between gap-x-6 px-5 py-4 sm:px-6"
                        >
                          <span className="font-semibold">{invite.email}</span>
                          <span className="text-sm text-muted-foreground">
                            <span className="capitalize">{invite.role}</span>, {invite.status},
                            expires {formatDisplayDate(invite.expires_at)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p>No pending invites.</p>
                  )}
                </Tab.Panel>

                <Tab.Panel>
                  <dl className="sheet divide-y divide-border">
                    {[
                      ['Organization name', activeOrg.name],
                      ['Web address name', activeOrg.slug],
                      ['Plan', activeOrg.plan_tier],
                    ].map(([label, value]) => (
                      <div key={label} className="grid gap-1 px-5 py-4 sm:grid-cols-[14rem_1fr] sm:px-6">
                        <dt className="font-semibold">{label}</dt>
                        <dd className={label === 'Plan' ? 'capitalize' : undefined}>{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Tab.Panel>
              </Tab.Panels>
            </Tab.Group>
          )}
        </>
      )}

      <CreateOrgModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onCreated={fetchOrgs}
      />
    </AppShell>
  )
}
