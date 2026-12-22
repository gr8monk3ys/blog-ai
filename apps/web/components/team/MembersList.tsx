'use client'

import { useState } from 'react'
import type { OrganizationMember, OrganizationRole } from '../../types/team'
import { apiFetch, API_ENDPOINTS } from '../../lib/api'
import { formatDisplayDate } from '@/lib/format'

interface MembersListProps {
  orgId: string
  members: OrganizationMember[]
  currentUserId: string
  currentUserRole: OrganizationRole
  onMemberUpdated: () => void
}

const ASSIGNABLE_ROLES: OrganizationRole[] = ['admin', 'member', 'viewer']

export default function MembersList({
  orgId,
  members,
  currentUserId,
  currentUserRole,
  onMemberUpdated,
}: MembersListProps) {
  const [updatingUser, setUpdatingUser] = useState<string | null>(null)
  const canManage = currentUserRole === 'owner' || currentUserRole === 'admin'

  const handleRoleChange = async (userId: string, newRole: OrganizationRole) => {
    setUpdatingUser(userId)
    try {
      await apiFetch(API_ENDPOINTS.organizations.updateMember(orgId, userId), {
        method: 'PATCH',
        body: JSON.stringify({ role: newRole }),
      })
      onMemberUpdated()
    } catch (err) {
      console.error('Failed to update member role:', err)
    } finally {
      setUpdatingUser(null)
    }
  }

  const handleRemove = async (userId: string) => {
    if (!confirm('Remove this member from the organization?')) return
    setUpdatingUser(userId)
    try {
      await apiFetch(API_ENDPOINTS.organizations.removeMember(orgId, userId), {
        method: 'DELETE',
      })
      onMemberUpdated()
    } catch (err) {
      console.error('Failed to remove member:', err)
    } finally {
      setUpdatingUser(null)
    }
  }

  return (
    <div className="sheet overflow-x-auto">
      <table className="min-w-full divide-y divide-border">
        <thead>
          <tr>
            <th className="px-4 py-3 text-left text-sm font-semibold">
              Member
            </th>
            <th className="px-4 py-3 text-left text-sm font-semibold">
              Role
            </th>
            <th className="px-4 py-3 text-left text-sm font-semibold">
              Joined
            </th>
            {canManage && (
              <th className="px-4 py-3 text-right text-sm font-semibold">
                Actions
              </th>
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {members.map((member) => {
            const isSelf = member.user_id === currentUserId
            const isOwner = member.role === 'owner'
            const isUpdating = updatingUser === member.user_id

            return (
              <tr key={member.user_id} className={isUpdating ? 'opacity-50' : ''}>
                <td className="px-4 py-3 text-sm text-foreground">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 flex items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">
                      {(member.email || member.user_id).charAt(0).toUpperCase()}
                    </div>
                    <span className="truncate max-w-[200px]">
                      {member.email || member.user_id.slice(0, 12) + '...'}
                    </span>
                    {isSelf && (
                      <span className="text-sm text-muted-foreground">(you)</span>
                    )}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <span className="text-sm">
                    {member.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-sm text-muted-foreground">
                  {formatDisplayDate(member.joined_at)}
                </td>
                {canManage && (
                  <td className="px-4 py-3 text-right">
                    {!isOwner && !isSelf && (
                      <div className="flex items-center justify-end gap-2">
                        <select
                          name="role"
                          aria-label={`Role for ${member.email || member.user_id}`}
                          value={member.role}
                          onChange={(e) => handleRoleChange(member.user_id, e.target.value as OrganizationRole)}
                          disabled={isUpdating}
                          className="input-field rounded-xs px-3 text-base h-11"
                        >
                          {ASSIGNABLE_ROLES.map((r) => (
                            <option key={r} value={r}>{r}</option>
                          ))}
                        </select>
                        <button
                          onClick={() => handleRemove(member.user_id)}
                          disabled={isUpdating}
                          className="label-link text-sm text-destructive"
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
    </div>
  )
}
