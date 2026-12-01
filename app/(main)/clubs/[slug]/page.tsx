'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Calendar, MapPin, Users, ArrowLeft, ArrowRight } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { clubThemeFromOrg, clubThemeStyle } from '@/lib/club-theme';
import { ClubLoadingState } from '@/components/ClubLoadingState';
import type {
  OrganizationPublic,
  ClubEventPublic,
  ClubAnnouncementPublic,
  ClubLeadership,
} from '@/lib/club-types';

export default function ClubPublicPage() {
  const params = useParams();
  const slug = String(params?.slug || '');
  const { user, loading: authLoading } = useAuth();

  const [org, setOrg] = useState<OrganizationPublic | null>(null);
  const [events, setEvents] = useState<ClubEventPublic[]>([]);
  const [announcements, setAnnouncements] = useState<ClubAnnouncementPublic[]>([]);
  const [memberCount, setMemberCount] = useState<number | null>(null);
  const [membership, setMembership] = useState<{ status: string; role: string } | null>(null);
  const [membershipError, setMembershipError] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!slug || authLoading) return;

    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      setMembership(null);
      setMembershipError('');

      const { data: orgData, error: orgErr } = await supabase
        .from('organizations')
        .select(
          `id, name, slug, category, description, logo_url, status,
           about, mission, vision, objectives, join_info, payment_instructions,
           membership_fee, contact_email, contact_phone, leadership_json,
           theme_primary, theme_secondary, theme_accent`
        )
        .eq('slug', slug)
        .eq('status', 'active')
        .maybeSingle();

      if (orgErr || !orgData) {
        if (!active) return;
        setError('This club was not found or is not public yet.');
        setOrg(null);
        setLoading(false);
        return;
      }

      if (!active) return;
      const organization = orgData as OrganizationPublic;
      setOrg(organization);

      const [{ data: eventData }, { data: annData }, { count }] = await Promise.all([
        supabase
          .from('club_events')
          .select(
            'id, title, description, location, event_date, poster_url, fee, status, is_cancelled'
          )
          .eq('organization_id', organization.id)
          .eq('status', 'published')
          .eq('is_cancelled', false)
          .order('event_date', { ascending: true }),
        supabase
          .from('club_announcements')
          .select('id, title, body, is_pinned, created_at, visibility')
          .eq('organization_id', organization.id)
          .eq('visibility', 'public')
          .order('is_pinned', { ascending: false })
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('organization_memberships')
          .select('*', { count: 'exact', head: true })
          .eq('organization_id', organization.id)
          .eq('status', 'active'),
      ]);

      if (!active) return;
      setEvents((eventData || []) as ClubEventPublic[]);
      setAnnouncements((annData || []) as ClubAnnouncementPublic[]);
      setMemberCount(typeof count === 'number' ? count : null);

      if (user) {
        const { data: membershipData, error: membershipQueryError } = await supabase
          .from('organization_memberships')
          .select('status, role')
          .eq('organization_id', organization.id)
          .eq('user_id', user.id)
          .maybeSingle();

        if (!active) return;
        if (membershipQueryError) {
          setMembershipError('We could not confirm your membership. Refresh this page to try again.');
        } else {
          setMembership(membershipData);
        }
      }

      setLoading(false);
    };

    void load();
    return () => {
      active = false;
    };
  }, [authLoading, slug, user]);

  const theme = useMemo(() => clubThemeFromOrg(org || {}), [org]);
  const leadership: ClubLeadership[] = Array.isArray(org?.leadership_json)
    ? org!.leadership_json
    : [];

  if (loading) {
    return <ClubLoadingState label="Loading club..." />;
  }

  if (error || !org) {
    return (
      <div className="mx-auto max-w-lg px-5 py-16 text-center">
        <p className="text-lg font-semibold text-[#001533]">{error || 'Club not found'}</p>
        <Link href="/clubs" className="mt-4 inline-block text-[#0047B3] font-semibold">
          ← Back to clubs
        </Link>
      </div>
    );
  }

  return (
    <div style={clubThemeStyle(theme)} className="min-h-screen bg-[#F8FAFC] text-[var(--club-secondary)]">
      <header
        className="px-5 py-6 text-white"
        style={{ backgroundColor: 'var(--club-secondary)' }}
      >
        <div className="mx-auto max-w-5xl">
          <Link href="/clubs" className="inline-flex items-center gap-2 text-sm text-white/80 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> All clubs
          </Link>
          <div className="mt-6 flex flex-col gap-5 sm:flex-row sm:items-center">
            {org.logo_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={org.logo_url}
                alt={org.name}
                className="h-20 w-20 rounded-2xl object-cover ring-2 ring-white/20"
              />
            ) : (
              <div
                className="flex h-20 w-20 items-center justify-center rounded-2xl text-2xl font-bold"
                style={{ backgroundColor: 'var(--club-primary)' }}
              >
                {org.name.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div>
              <p className="text-sm font-semibold uppercase tracking-wider text-white/70">
                {org.category}
              </p>
              <h1 className="text-3xl font-bold sm:text-4xl">{org.name}</h1>
              <p className="mt-2 max-w-2xl text-white/85">{org.description}</p>
              {memberCount !== null && (
                <p className="mt-3 inline-flex items-center gap-2 text-sm text-white/80">
                  <Users className="h-4 w-4" /> {memberCount} active members
                </p>
              )}
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-10 px-5 py-10">
        {(org.about || org.mission) && (
          <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-100 sm:p-8">
            <h2 className="text-xl font-bold" style={{ color: 'var(--club-primary)' }}>
              About
            </h2>
            {org.about && <p className="mt-3 leading-relaxed text-gray-700 whitespace-pre-wrap">{org.about}</p>}
            {org.mission && (
              <div className="mt-6">
                <h3 className="font-semibold text-gray-900">Mission</h3>
                <p className="mt-1 text-gray-700 whitespace-pre-wrap">{org.mission}</p>
              </div>
            )}
            {org.vision && (
              <div className="mt-4">
                <h3 className="font-semibold text-gray-900">Vision</h3>
                <p className="mt-1 text-gray-700 whitespace-pre-wrap">{org.vision}</p>
              </div>
            )}
          </section>
        )}

        {leadership.length > 0 && (
          <section>
            <h2 className="text-xl font-bold" style={{ color: 'var(--club-primary)' }}>
              Leadership
            </h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {leadership.map((person, i) => (
                <div key={`${person.name}-${i}`} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
                  <p className="font-semibold text-gray-900">{person.name}</p>
                  <p className="text-sm" style={{ color: 'var(--club-accent)' }}>
                    {person.role}
                  </p>
                  {person.bio && <p className="mt-2 text-sm text-gray-600">{person.bio}</p>}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-100 sm:p-8">
          <h2 className="text-xl font-bold" style={{ color: 'var(--club-primary)' }}>
            Join this club
          </h2>
          {org.join_info && (
            <p className="mt-3 whitespace-pre-wrap text-gray-700">{org.join_info}</p>
          )}
          {Number(org.membership_fee) > 0 && (
            <p className="mt-3 text-sm font-semibold text-gray-900">
              Membership fee: KSh {Number(org.membership_fee).toLocaleString()}
            </p>
          )}
          {org.payment_instructions && (
            <div className="mt-4 rounded-xl bg-gray-50 p-4 text-sm text-gray-700 whitespace-pre-wrap">
              {org.payment_instructions}
            </div>
          )}
          <div className="mt-6">
            {membershipError ? (
              <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
                {membershipError}
              </p>
            ) : membership?.status === 'active' ? (
              <Link
                href={`/clubs/${org.slug}/portal`}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--club-primary)' }}
              >
                Open member portal <ArrowRight className="h-4 w-4" />
              </Link>
            ) : membership?.status === 'pending' ? (
              <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm font-medium text-amber-900">
                Your membership request is awaiting club review.
              </p>
            ) : user ? (
              <Link
                href={`/clubs/${org.slug}/join`}
                className="inline-flex rounded-xl px-5 py-3 text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--club-primary)' }}
              >
                Apply for membership
              </Link>
            ) : (
              <Link
                href="/login"
                className="inline-flex rounded-xl px-5 py-3 text-sm font-semibold text-white"
                style={{ backgroundColor: 'var(--club-primary)' }}
              >
                Sign in to apply
              </Link>
            )}
          </div>
        </section>

        <section>
          <h2 className="text-xl font-bold" style={{ color: 'var(--club-primary)' }}>
            Upcoming events
          </h2>
          {events.length === 0 ? (
            <p className="mt-3 text-gray-500">No public events scheduled yet.</p>
          ) : (
            <div className="mt-4 grid gap-4">
              {events.map((event) => (
                <article
                  key={event.id}
                  className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100"
                >
                  <h3 className="text-lg font-semibold text-gray-900">{event.title}</h3>
                  <div className="mt-2 flex flex-wrap gap-4 text-sm text-gray-600">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="h-4 w-4" />
                      {new Date(event.event_date).toLocaleString()}
                    </span>
                    {event.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="h-4 w-4" />
                        {event.location}
                      </span>
                    )}
                  </div>
                  {event.description && (
                    <p className="mt-3 text-gray-700">{event.description}</p>
                  )}
                  {Number(event.fee) > 0 && (
                    <p className="mt-2 text-sm font-semibold">
                      Fee: KSh {Number(event.fee).toLocaleString()}
                    </p>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>

        {announcements.length > 0 && (
          <section>
            <h2 className="text-xl font-bold" style={{ color: 'var(--club-primary)' }}>
              Announcements
            </h2>
            <div className="mt-4 space-y-3">
              {announcements.map((a) => (
                <div key={a.id} className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-gray-100">
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-semibold text-gray-900">{a.title}</h3>
                    {a.is_pinned && (
                      <span className="text-xs font-semibold text-[var(--club-accent)]">Pinned</span>
                    )}
                  </div>
                  <p className="mt-2 whitespace-pre-wrap text-gray-700">{a.body}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {(org.contact_email || org.contact_phone) && (
          <section className="rounded-2xl bg-white p-6 text-sm text-gray-700 shadow-sm ring-1 ring-gray-100">
            <h2 className="font-bold text-gray-900">Contact</h2>
            {org.contact_email && <p className="mt-2">Email: {org.contact_email}</p>}
            {org.contact_phone && <p className="mt-1">Phone: {org.contact_phone}</p>}
          </section>
        )}
      </main>
    </div>
  );
}