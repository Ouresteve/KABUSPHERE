'use client';

import { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, BookOpen, CalendarDays, MessageCircle, User } from 'lucide-react';
import { UserName, type UserBadge } from '@/components/UserName';
import { useAuth } from '@/lib/auth-context';
import { supabase } from '@/lib/supabase';

type MemberProfile = {
  id: string;
  full_name: string;
  course: string | null;
  year: string | null;
  avatar_url: string | null;
  whatsapp_url: string | null;
  badges: UserBadge[];
};

export default function MemberProfileView({ userId }: { userId: string }) {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [profile, setProfile] = useState<MemberProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!authLoading && !user) {
      router.replace('/login');
    }
  }, [authLoading, user, router]);

  useEffect(() => {
    if (authLoading || !user) return;

    let active = true;
    const fetchProfile = async () => {
      const { data, error: profileError } = await supabase.rpc('get_member_public_profile', {
        p_user_id: userId,
      });

      if (!active) return;
      if (profileError) {
        console.error('Could not load member profile:', profileError.message);
        setError(profileError.code === 'P0002' ? 'This profile could not be found.' : 'We could not load this profile. Please try again.');
      } else if (data) {
        setProfile(data as MemberProfile);
      } else {
        setError('This profile could not be found.');
      }
      setLoading(false);
    };

    void fetchProfile();
    return () => {
      active = false;
    };
  }, [authLoading, user, userId]);

  if (authLoading || loading || !user) {
    return (
      <div className="min-h-screen bg-[#F8FAFC] px-5 pb-24 pt-12">
        <div className="mx-auto max-w-3xl animate-pulse space-y-5">
          <div className="h-52 rounded-3xl bg-gradient-to-br from-blue-100 to-blue-200" />
          <div className="-mt-10 space-y-5 rounded-3xl bg-white p-6 shadow-sm">
            <div className="h-6 w-48 rounded bg-gray-200" />
            <div className="h-4 w-64 rounded bg-gray-100" />
            <div className="h-14 rounded-xl bg-gray-100" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !profile) {
    return (
      <main className="min-h-screen bg-[#F8FAFC] px-5 pb-24 pt-12">
        <div className="mx-auto max-w-xl rounded-3xl bg-white p-8 text-center shadow-sm">
          <p role="alert" className="font-semibold text-[#001533]">
            {error || 'This profile could not be found.'}
          </p>
          <Link href="/home" className="mt-5 inline-flex items-center gap-2 font-semibold text-[#0047B3]">
            <ArrowLeft className="h-4 w-4" /> Back to feed
          </Link>
        </div>
      </main>
    );
  }

  const whatsappUrl = profile.whatsapp_url
    ? `${profile.whatsapp_url}?text=${encodeURIComponent(`Hi ${profile.full_name}, I found your profile on KABUSphere.`)}`
    : null;

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-24">
      <header className="bg-gradient-to-br from-[#001533] to-[#0047B3] px-6 pb-12 pt-10 text-white">
        <div className="mx-auto max-w-3xl">
          <Link href="/home" className="inline-flex items-center gap-2 text-sm font-semibold text-blue-100 hover:text-white">
            <ArrowLeft className="h-4 w-4" /> Back to feed
          </Link>
          <div className="mt-8 flex flex-col items-center text-center">
            <div className="flex h-24 w-24 items-center justify-center overflow-hidden rounded-full border-4 border-white/30 bg-white/15">
              {profile.avatar_url ? (
                <Image
                  src={profile.avatar_url}
                  alt=""
                  width={96}
                  height={96}
                  unoptimized
                  className="h-full w-full object-cover"
                />
              ) : (
                <User aria-hidden="true" className="h-12 w-12 text-white/80" />
              )}
            </div>
            <UserName
              name={profile.full_name || 'Kabarak student'}
              badges={profile.badges}
              className="mt-4 justify-center text-2xl font-bold"
              nameClassName="text-white"
            />
            <p className="mt-1 text-sm text-blue-100">KABUSphere member</p>
          </div>
        </div>
      </header>

      <main className="mx-auto -mt-6 max-w-3xl space-y-5 px-5 lg:px-8">
        <section className="grid gap-4 rounded-3xl bg-white p-6 shadow-sm sm:grid-cols-2 sm:p-8">
          <ProfileField icon={<BookOpen aria-hidden="true" className="h-5 w-5" />} label="Course" value={profile.course} />
          <ProfileField icon={<CalendarDays aria-hidden="true" className="h-5 w-5" />} label="Year of study" value={profile.year} />
        </section>

        <section className="rounded-3xl bg-white p-6 shadow-sm sm:p-8">
          <h2 className="text-lg font-bold text-[#001533]">Get in touch</h2>
          <p className="mt-1 text-sm text-gray-500">
            Email and phone number are not displayed on this profile.
          </p>
          {whatsappUrl ? (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[#16A34A] px-5 py-3 font-semibold text-white transition hover:bg-[#15803D] sm:w-auto"
            >
              <MessageCircle aria-hidden="true" className="h-5 w-5" />
              Message on WhatsApp
            </a>
          ) : (
            <p className="mt-5 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-500">
              WhatsApp contact is not available for this member.
            </p>
          )}
        </section>
      </main>
    </div>
  );
}

function ProfileField({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string | null;
}) {
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-gray-50 p-4">
      <span className="mt-0.5 text-[#0047B3]">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">{label}</p>
        <p className="mt-1 break-words font-medium text-[#001533]">{value || 'Not provided'}</p>
      </div>
    </div>
  );
}
