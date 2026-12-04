import { BadgeCheck } from 'lucide-react';
import Link from 'next/link';

export type UserBadge = {
  is_visible?: boolean;
  badge?: {
    id?: string;
    name: string;
    color: string;
    kind: 'school' | 'club';
    image_url?: string | null;
  } | {
    id?: string;
    name: string;
    color: string;
    kind: 'school' | 'club';
    image_url?: string | null;
  }[] | null;
};

const badgeColors: Record<string, string> = {
  blue: 'bg-blue-100 text-blue-800',
  green: 'bg-green-100 text-green-800',
  purple: 'bg-purple-100 text-purple-800',
  amber: 'bg-amber-100 text-amber-800',
  rose: 'bg-rose-100 text-rose-800',
};

export function UserName({
  name,
  badges = [],
  className = '',
  nameClassName = '',
  profileId,
}: {
  name: string;
  badges?: UserBadge[];
  className?: string;
  nameClassName?: string;
  profileId?: string;
}) {
  const content = (
    <>
      <span className={nameClassName}>{name}</span>
      {badges
        .filter((entry) => entry.is_visible !== false && entry.badge)
        .flatMap((entry) => {
          const badge = Array.isArray(entry.badge) ? entry.badge[0] : entry.badge;
          if (!badge) return null;
          return (
            <span
              key={badge.id || `${badge.kind}:${badge.name}`}
              title={badge.kind === 'school' ? `School badge: ${badge.name}` : `Club badge: ${badge.name}`}
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold leading-4 ${badgeColors[badge.color] || badgeColors.blue}`}
            >
              {badge.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={badge.image_url} alt="" className="h-3.5 w-3.5 rounded-full object-cover" />
              ) : (
                <BadgeCheck aria-hidden="true" className="h-3 w-3" />
              )}
              {badge.name}
            </span>
          );
        })}
    </>
  );

  const wrapperClassName = `inline-flex flex-wrap items-center gap-x-1.5 gap-y-1 ${className}`;
  if (profileId) {
    return (
      <Link
        href={`/profile/${profileId}`}
        aria-label={`View ${name}'s profile`}
        className={`${wrapperClassName} rounded-sm hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0047B3]`}
      >
        {content}
      </Link>
    );
  }

  return <span className={wrapperClassName}>{content}</span>;
}
