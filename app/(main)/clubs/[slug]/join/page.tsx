'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { ClubLoadingState } from '@/components/ClubLoadingState';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { clubThemeFromOrg, clubThemeStyle } from '@/lib/club-theme';
import { isPresidentialAwardScheme } from '@/lib/club-utils';
import type { OrganizationPublic } from '@/lib/club-types';

export default function ClubJoinPage() {
  const params = useParams();
  const slug = String(params?.slug || '');
  const { user, loading: authLoading } = useAuth();

  const [org, setOrg] = useState<OrganizationPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profileNotice, setProfileNotice] = useState('');
  const [done, setDone] = useState(false);

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [studentId, setStudentId] = useState('');
  const [course, setCourse] = useState('');
  const [yearOfStudy, setYearOfStudy] = useState('');
  const [mpesaCode, setMpesaCode] = useState('');
  const [amountClaimed, setAmountClaimed] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [payerName, setPayerName] = useState('');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    if (!slug) return;

    const load = async () => {
      setLoading(true);
      setError(null);

      const { data, error: orgErr } = await supabase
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

      if (orgErr || !data) {
        setError('Club not found.');
        setOrg(null);
      } else {
        setOrg(data as OrganizationPublic);
        const fee = Number(data.membership_fee || 0);
        if (fee > 0) {
          setAmountClaimed(String(fee));
        }
      }
      setLoading(false);
    };

    load();
  }, [slug]);

  useEffect(() => {
    if (!user) return;

    const prefill = async () => {
      const { data, error: profileError } = await supabase
        .from('profiles')
        .select('full_name, student_id, course, year, whatsapp_number')
        .eq('id', user.id)
        .maybeSingle();

      if (profileError) {
        setProfileNotice('Some saved details could not be loaded. You can enter them below.');
      }

      const metadata = user.user_metadata;
      setFullName((current) =>
        current ||
        data?.full_name ||
        String(metadata?.full_name || metadata?.name || user.email?.split('@')[0] || ''),
      );
      setEmail((current) => current || user.email || '');
      setStudentId((current) => current || data?.student_id || String(metadata?.student_id || ''));
      setCourse((current) => current || data?.course || String(metadata?.course || ''));
      setYearOfStudy((current) => current || data?.year || String(metadata?.year || ''));
      setPhone((current) =>
        current || data?.whatsapp_number || String(metadata?.phone || metadata?.whatsapp_number || ''),
      );
    };

    prefill();
  }, [user]);

  const theme = useMemo(() => clubThemeFromOrg(org || {}), [org]);
  const feeRequired = Number(org?.membership_fee || 0) > 0;
  const isPasClub = isPresidentialAwardScheme(org?.name);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !org) return;

    setSubmitting(true);
    setError(null);

    const code = mpesaCode.trim().toUpperCase().replace(/\s+/g, '');
    const amount = feeRequired ? Number(amountClaimed) : null;

    if (feeRequired) {
      if (!code) {
        setError('M-Pesa transaction code is required for this club.');
        setSubmitting(false);
        return;
      }
      if (amount === null || !Number.isFinite(amount) || amount <= 0) {
        setError('Enter a positive amount paid.');
        setSubmitting(false);
        return;
      }
    }

    const { error: appErr } = await supabase.rpc('submit_club_membership_application', {
      p_organization_id: org.id,
      p_full_name: fullName.trim(),
      p_email: email.trim(),
      p_phone: phone.trim() || null,
      p_student_id: studentId.trim() || null,
      p_course: course.trim() || null,
      p_year_of_study: yearOfStudy.trim() || null,
      p_notes: notes.trim(),
      p_mpesa_code: feeRequired ? code : null,
      p_amount_claimed: amount,
      p_payment_date: feeRequired ? paymentDate || null : null,
      p_payer_mpesa_name: feeRequired ? payerName.trim() || null : null,
    });

    if (appErr) {
      const msg = appErr.message || 'Could not submit application.';
      if (msg.includes('club_payment_records_mpesa_code_unique')) {
        setError('This M-Pesa code is already recorded. Check the code or contact the Treasurer.');
      } else if (msg.toLowerCase().includes('already an active member')) {
        setError('You are already an active member of this club.');
      } else if (msg.includes('club_membership_applications_open_unique')) {
        setError('You already have an open application for this club.');
      } else if (msg.toLowerCase().includes('duplicate') || appErr.code === '23505') {
        setError(msg);
      } else {
        setError(msg);
      }
      setSubmitting(false);
      return;
    }

    setSubmitting(false);
    setDone(true);
  };

  if (authLoading || loading) {
    return <ClubLoadingState label="Loading membership application..." />;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="text-lg font-semibold text-[#001533]">Sign in to apply</p>
        <Link href="/login" className="mt-4 inline-block font-semibold text-[#0047B3]">
          Go to login
        </Link>
      </div>
    );
  }

  if (error && !org) {
    return (
      <div className="mx-auto max-w-md px-5 py-16 text-center">
        <p className="font-semibold text-[#001533]">{error}</p>
        <Link href="/clubs" className="mt-4 inline-block text-[#0047B3]">
          ← Clubs
        </Link>
      </div>
    );
  }

  if (!org) return null;

  if (done) {
    return (
      <div style={clubThemeStyle(theme)} className="mx-auto max-w-lg px-5 py-16 text-center">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--club-secondary)' }}>
          Application submitted
        </h1>
        <p className="mt-3 text-gray-600">
          {feeRequired
            ? 'Your application is with the Treasurer for payment verification. Club administration will review admission only after the payment is verified.'
            : 'Your application is waiting for a club administrator to review. No membership payment is required.'}
        </p>
        <Link
          href={`/clubs/${org.slug}`}
          className="mt-6 inline-flex rounded-xl px-5 py-3 text-sm font-semibold text-white"
          style={{ backgroundColor: 'var(--club-primary)' }}
        >
          Back to {org.name}
        </Link>
      </div>
    );
  }

  return (
    <div style={clubThemeStyle(theme)} className="min-h-screen bg-[#F8FAFC] px-5 py-8">
      <div className="mx-auto max-w-lg">
        <Link
          href={`/clubs/${org.slug}`}
          className="inline-flex items-center gap-2 text-sm font-semibold"
          style={{ color: 'var(--club-primary)' }}
        >
          <ArrowLeft className="h-4 w-4" /> {org.name}
        </Link>

        <h1 className="mt-6 text-2xl font-bold text-[#001533]">Membership application</h1>
        <p className="mt-2 text-sm text-gray-600">
          M-Pesa codes are references only. They are not proof of payment until the Treasurer verifies them.
        </p>

        {org.payment_instructions && (
          <div className="mt-4 rounded-xl bg-white p-4 text-sm text-gray-700 shadow-sm ring-1 ring-gray-100 whitespace-pre-wrap">
            {org.payment_instructions}
          </div>
        )}

        <form onSubmit={onSubmit} className="mt-6 space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-gray-100">
          <Field label="Full name" value={fullName} onChange={setFullName} required />
          <Field label="Email" type="email" value={email} onChange={setEmail} required />
          <Field label="Phone / WhatsApp" value={phone} onChange={setPhone} />
          <Field label="Student REG.NO." value={studentId} onChange={setStudentId} />
          <Field label="Course" value={course} onChange={setCourse} />
          <Field label="Year of study" value={yearOfStudy} onChange={setYearOfStudy} />

          <div className="border-t border-gray-100 pt-4">
            <p className="text-sm font-semibold text-gray-900">Payment details</p>
            {feeRequired ? (
              <p className="mt-1 text-sm text-gray-600">
                {isPasClub ? 'Required registration fee' : 'Expected membership fee'}: KSh{' '}
                {Number(org.membership_fee).toLocaleString()}
              </p>
            ) : (
              <p className="mt-1 text-sm text-gray-600">No membership payment is required.</p>
            )}
          </div>

          {feeRequired && (
            <>
              <Field
                label="M-Pesa transaction code"
                value={mpesaCode}
                onChange={setMpesaCode}
                required
                placeholder="e.g. QH7X..."
              />
              <Field
                label="Amount paid (KSh)"
                type="number"
                value={amountClaimed}
                onChange={setAmountClaimed}
                required
              />
              <Field label="Payment date" type="date" value={paymentDate} onChange={setPaymentDate} />
              <Field label="Name on M-Pesa" value={payerName} onChange={setPayerName} />
            </>
          )}
          <Field label="Notes" value={notes} onChange={setNotes} textarea />

          {profileNotice && (
            <p role="status" className="text-sm text-amber-800">{profileNotice}</p>
          )}
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-xl py-3 text-sm font-semibold text-white disabled:opacity-60"
            style={{ backgroundColor: 'var(--club-primary)' }}
          >
            {submitting ? 'Submitting…' : 'Submit application'}
          </button>
        </form>
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  type = 'text',
  required,
  placeholder,
  textarea,
  readOnly = false,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  textarea?: boolean;
  readOnly?: boolean;
}) {
  const className =
    'mt-1 w-full rounded-xl border border-gray-200 px-3 py-2.5 text-sm outline-none focus:border-[#0047B3]';
  return (
    <label className="block text-sm font-medium text-gray-800">
      {label}
      {textarea ? (
        <textarea
          className={className}
          rows={3}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          placeholder={placeholder}
        />
      ) : (
        <input
          className={className}
          type={type}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          placeholder={placeholder}
          readOnly={readOnly}
        />
      )}
    </label>
  );
}