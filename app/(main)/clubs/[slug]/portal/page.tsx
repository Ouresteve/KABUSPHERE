'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, ArrowRight, BadgeCheck, CalendarDays, Megaphone } from 'lucide-react';
import { ClubLoadingState } from '@/components/ClubLoadingState';
import { useAuth } from '@/lib/auth-context';
import { clubThemeFromOrg, clubThemeStyle } from '@/lib/club-theme';
import { supabase } from '@/lib/supabase';

type ClubSummary = {
  id: string;
  name: string;
  slug: string;
  category: string;
  logo_url: string | null;
  theme_primary: string | null;
  theme_secondary: string | null;
  theme_accent: string | null;
};

type MemberAnnouncement = {
  id: string;
  title: string;
  body: string;
  is_pinned: boolean;
  created_at: string;
  author_name: string;
};

type MemberBadge = {
  badge_id: string;
  name: string;
  color: string;
  description: string;
  is_visible: boolean;
};

type ClubMemberData = {
  announcements: MemberAnnouncement[];
  caller_club_badges: MemberBadge[];
  caller_join_date: string | null;
};

type ClubEvent = {
  id: string;
  title: string;
  description: string;
  location: string;
  event_date: string;
};

const roleLabels: Record<string, string> = {
  administrator: 'Club administrator',
  treasurer: 'Treasurer',
  secretary: 'Secretary',
  manager: 'Club manager',
  owner: 'Club owner',
  club_admin: 'Club administrator',
  membership_manager: 'Membership manager',
  event_manager: 'Event manager',
  member: 'Member',
};

function formatDate(value: string) {
  return new Date(value).toLocaleDateString('en-KE', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export default function ClubMemberPortalPage() {
  const params = useParams();
  const slug = String(params?.slug || '');
  const { user, loading: authLoading } = useAuth();
  const [club, setClub] = useState<ClubSummary | null>(null);
  const [memberData, setMemberData] = useState<ClubMemberData | null>(null);
  const [memberRole, setMemberRole] = useState('member');
  const [events, setEvents] = useState<ClubEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDenied, setAccessDenied] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (authLoading || !slug) return;

    if (!user) {
      return;
    }

    let active = true;
    const loadPortal = async () => {
      setLoading(true);
      setAccessDenied(false);
      setError('');
      const [clubResult, memberDataResult] = await Promise.all([
        supabase
          .from('organizations')
          .select('id, name, slug, category, logo_url, theme_primary, theme_secondary, theme_accent')
          .eq('slug', slug)
          .eq('status', 'active')
          .maybeSingle(),
        supabase.rpc('get_club_member_data', { p_slug: slug }),
      ]);

      if (!active) return;

      if (clubResult.error || !clubResult.data) {
        setError(clubResult.error?.message || 'This club was not found or is not active.');
        setLoading(false);
        return;
      }

      setClub(clubResult.data as ClubSummary);

      if (memberDataResult.error) {
        if (
          memberDataResult.error.code === '42501' ||
          memberDataResult.error.message.toLowerCase().includes('active member')
        ) {
          setAccessDenied(true);
        } else {
          setError(memberDataResult.error.message);
        }
        setLoading(false);
        return;
      }

      const [membershipResult, eventsResult] = await Promise.all([
        supabase
          .from('organization_memberships')
          .select('role, status')
          .eq('organization_id', clubResult.data.id)
          .eq('user_id', user.id)
          .maybeSingle(),
        supabase
          .from('club_events')
          .select('id, title, description, location, event_date')
          .eq('organization_id', clubResult.data.id)
          .eq('is_cancelled', false)
          .gt('event_date', new Date().toISOString())
          .order('event_date', { ascending: true })
          .limit(5),
      ]);

      if (!active) return;

      if (membershipResult.error || eventsResult.error) {
        setError(
          membershipResult.error?.message ||
            eventsResult.error?.message ||
            'Could not load your club portal.',
        );
        setLoading(false);
        return;
      }

      if (membershipResult.data?.status !== 'active') {
        setAccessDenied(true);
      } else {
        setMemberRole(membershipResult.data.role);
        setMemberData((memberDataResult.data || {}) as ClubMemberData);
        setEvents((eventsResult.data || []) as ClubEvent[]);
      }
      setLoading(false);
    };

    void loadPortal();
    return () => {
      active = false;
    };
  }, [authLoading, slug, user]);

  const theme = useMemo(() => clubThemeFromOrg(club || {}), [club]);

  if (authLoading) {
    return <ClubLoadingState label="Loading your member portal..." />;
  }

  if (!user) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-[#F8FAFC] px-5 py-12">
        <section className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-[#001533]">Sign in to your club portal</h1>
          <p className="mt-3 text-sm leading-relaxed text-gray-600">
            Sign in with the account that has an active membership in this club.
          </p>
          <Link
            href="/login"
            className="mt-6 inline-flex rounded-xl bg-[#0047B3] px-5 py-3 text-sm font-semibold text-white hover:bg-[#003B99]"
          >
            Sign in
          </Link>
        </section>
      </main>
    );
  }

  if (loading) {
    return <ClubLoadingState label="Loading your member portal..." />;
  }

  if (error || accessDenied || !club || !memberData) {
    return (
      <main className="flex min-h-[60vh] items-center justify-center bg-[#F8FAFC] px-5 py-12">
        <section className="w-full max-w-md rounded-3xl bg-white p-7 text-center shadow-sm">
          <h1 className="text-2xl font-bold text-[#001533]">
            {accessDenied ? 'Active membership required' : 'Member portal unavailable'}
          </h1>
          <p role={error ? 'alert' : undefined} className="mt-3 text-sm leading-relaxed text-gray-600">
            {error ||
              'This portal is for active members. If your application is pending, check back after club officers review it.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href={`/clubs/${slug}`}
              className="inline-flex items-center gap-2 rounded-xl border border-gray-200 px-4 py-3 text-sm font-semibold text-[#001533] hover:bg-gray-50"
            >
              <ArrowLeft className="h-4 w-4" />
              Club page
            </Link>
            {accessDenied && (
              <Link
                href={`/clubs/${slug}/join`}
                className="inline-flex rounded-xl bg-[#0047B3] px-4 py-3 text-sm font-semibold text-white hover:bg-[#003B99]"
              >
                Apply for membership
              </Link>
            )}
          </div>
        </section>
      </main>
    );
  }

  const clubBadges = memberData.caller_club_badges || [];
  const announcements = memberData.announcements || [];
  const isOfficer = memberRole !== 'member';

  return (
    <main
      style={clubThemeStyle(theme)}
      className="min-h-screen bg-[#F8FAFC] pb-24 text-[#001533]"
    >
      <header className="px-5 py-6 text-white" style={{ backgroundColor: 'var(--club-secondary)' }}>
        <div className="mx-auto max-w-5xl">
          <Link
            href={`/clubs/${club.slug}`}
            className="inline-flex items-center gap-2 text-sm text-white/80 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
            Club page
          </Link>
          <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              {club.logo_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={club.logo_url}
                  alt=""
                  className="h-16 w-16 rounded-2xl object-cover ring-2 ring-white/20"
                />
              ) : (
                <div
                  className="flex h-16 w-16 items-center justify-center rounded-2xl text-xl font-bold"
                  style={{ backgroundColor: 'var(--club-primary)' }}
                >
                  {club.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-sm font-semibold uppercase tracking-wider text-white/70">
                  {club.category}
                </p>
                <h1 className="text-2xl font-bold sm:text-3xl">{club.name} member portal</h1>
              </div>
            </div>
            {isOfficer && (
              <Link
                href={`/clubs/${club.slug}/manage`}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-semibold text-[#001533] hover:bg-blue-50"
              >
                Manage club
                <ArrowRight className="h-4 w-4" />
              </Link>
            )}
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-8 px-5 py-8">
        <section className="grid gap-4 sm:grid-cols-3">
          <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
            <p className="text-sm text-gray-500">Membership</p>
            <p className="mt-2 inline-flex items-center gap-2 font-semibold text-green-800">
              <BadgeCheck className="h-5 w-5" />
              Active
            </p>
          </article>
          <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
            <p className="text-sm text-gray-500">Your club role</p>
            <p className="mt-2 font-semibold text-[#001533]">
              {roleLabels[memberRole] || 'Member'}
            </p>
          </article>
          <article className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
            <p className="text-sm text-gray-500">Member since</p>
            <p className="mt-2 font-semibold text-[#001533]">
              {memberData.caller_join_date ? formatDate(memberData.caller_join_date) : 'Active member'}
            </p>
          </article>
        </section>

        <section>
          <div className="mb-4 flex items-center gap-2">
            <Megaphone className="h-5 w-5" style={{ color: 'var(--club-primary)' }} />
            <h2 className="text-xl font-bold">Club announcements</h2>
          </div>
          {announcements.length === 0 ? (
            <p className="rounded-2xl bg-white p-5 text-sm text-gray-500 shadow-sm">
              There are no announcements yet.
            </p>
          ) : (
            <div className="space-y-3">
              {announcements.map((announcement) => (
                <article
                  key={announcement.id}
                  className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-semibold text-[#001533]">{announcement.title}</h3>
                    {announcement.is_pinned && (
                      <span
                        className="rounded-full px-3 py-1 text-xs font-semibold"
                        style={{
                          color: 'var(--club-primary)',
                          backgroundColor: 'color-mix(in srgb, var(--club-primary) 10%, white)',
                        }}
                      >
                        Pinned
                      </span>
                    )}
                  </div>
                  <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-gray-700">
                    {announcement.body}
                  </p>
                  <p className="mt-3 text-xs text-gray-500">
                    {announcement.author_name} · {formatDate(announcement.created_at)}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-4 flex items-center gap-2">
            <CalendarDays className="h-5 w-5" style={{ color: 'var(--club-primary)' }} />
            <h2 className="text-xl font-bold">Upcoming events</h2>
          </div>
          {events.length === 0 ? (
            <p className="rounded-2xl bg-white p-5 text-sm text-gray-500 shadow-sm">
              No upcoming events are scheduled.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100"
                >
                  <h3 className="font-semibold text-[#001533]">{event.title}</h3>
                  <p className="mt-2 text-sm font-medium" style={{ color: 'var(--club-primary)' }}>
                    {formatDate(event.event_date)}
                  </p>
                  {event.location && <p className="mt-1 text-sm text-gray-600">{event.location}</p>}
                  {event.description && (
                    <p className="mt-3 text-sm leading-relaxed text-gray-700">{event.description}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        <section>
          <div className="mb-4 flex items-center gap-2">
            <BadgeCheck className="h-5 w-5" style={{ color: 'var(--club-primary)' }} />
            <h2 className="text-xl font-bold">Your club badges</h2>
          </div>
          {clubBadges.length === 0 ? (
            <p className="rounded-2xl bg-white p-5 text-sm text-gray-500 shadow-sm">
              No club badges have been awarded to you yet.
            </p>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {clubBadges.map((badge) => (
                <article
                  key={badge.badge_id}
                  className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100"
                >
                  <div className="flex items-center justify-between gap-3">
                    <h3 className="font-semibold text-[#001533]">{badge.name}</h3>
                    <span
                      className="rounded-full px-2.5 py-1 text-xs font-semibold"
                      style={{
                        color: 'var(--club-primary)',
                        backgroundColor: 'color-mix(in srgb, var(--club-primary) 10%, white)',
                      }}
                    >
                      {badge.is_visible ? 'Visible on profile' : 'Hidden on profile'}
                    </span>
                  </div>
                  {badge.description && (
                    <p className="mt-2 text-sm text-gray-600">{badge.description}</p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
