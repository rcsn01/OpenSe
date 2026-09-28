import { cn } from '@repo/ui'
import { formatProfileName } from '../../../lib/profileFormatting'

const profileInitials = (profile: { full_name: string | null; username: string | null; email: string | null } | null | undefined) => {
  const name = formatProfileName(profile ?? null)
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join('') || 'OK'
}

export const IssueDetailAvatar = ({
  profile,
  className,
}: {
  profile: { full_name: string | null; username: string | null; email: string | null } | null | undefined
  className?: string
}) => (
  <span className={cn('inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-cyan-400 text-xs font-semibold text-slate-900', className)}>
    {profileInitials(profile)}
  </span>
)
