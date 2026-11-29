'use client';

import { FormEvent, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth-context';
import { clubThemeFromOrg, clubThemeStyle } from '@/lib/club-theme';
import type { OrganizationPublic } from '@/lib/club-types';

export default function ClubJoinPage() {
  const params = useParams();
  const slug = String(params?.slug || '');
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();

  const [org, setOrg] = useState<OrganizationPublic | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
        if (fee > 0) setAmountClaimed(String(fee));
      }
      setLoading(false);
    };

    load();
  }, [slug]);

  useEffect(() => {
    if (!user) return;

    const prefill = async () => {
      const { data } = await supabase
        .from('profiles')
        .select('full_name, student_id, course, year, whatsapp_number')
        .eq('id', user.id)
        .maybeSingle();

      if (data?.full_name) setFullName(data.full_name);
      if (data?.student_id) setStudentId(data.student_id);
      if (data?.course) setCourse(data.course);
      if (data?.year) setYearOfStudy(data.year);
      if (data?.whatsapp_number) setPhone(data.whatsapp_number);
      if (user.email) setEmail(user.email);
    };

    prefill();
  }, [user]);

  const theme = useMemo(() => clubThemeFromOrg(org || {}), [org]);
  const feeRequired = Number(org?.membership_fee || 0) > 0;

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || !org) return;

    setSubmitting(true);
    setError(null);

    const code = mpesaCode.trim().toUpperCase().replace(/\s+/g, '');
    const amount = amountClaimed.trim() === '' ? null : Number(amountClaimed);

    if (feeRequired) {
      if (!code) {
        setError('M-Pesa transaction code is required for this club.');
        setSubmitting(false);
        return;
      }
      if (amount === null || Number.isNaN(amount) || amount < 0) {
        setError('Enter a valid amount paid.');
        setSubmitting(false);
        return;
      }
    }

    const { data: appRow, error: appErr } = await supabase
      .from('club_membership_applications')
      .insert({
        organization_id: org.id,
        applicant_id: user.id,
        full_name: fullName.trim(),
        email: email.trim(),
        phone: phone.trim() || null,
        student_id: studentId.trim() || null,
        course: course.trim() || null,
        year_of_study: yearOfStudy.trim() || null,
        notes: notes.trim(),
        mpesa_code: code || null,
        amount_claimed: amount,
        payment_date: paymentDate || null,
        payer_mpesa_name: payerName.trim() || null,
        status: 'pending_treasurer',
      })
      .select('id')
      .single();

    if (appErr) {
      const msg = appErr.message || 'Could not submit application.';
      if (msg.toLowerCase().includes('duplicate') || appErr.code === '23505') {
        setError('You already have an open application for this club.');
      } else {
        setError(msg);
      }
      setSubmitting(false);
      return;
    }

    if (code && amount !== null && appRow?.id) {
      const { error: payErr } = await supabase.from('club_payment_records').insert({
        organization_id: org.id,
        purpose: 'membership',
        membership_application_id: appRow.id,
        payer_user_id: user.id,
        mpesa_code: code,
        payer_mpesa_name: payerName.trim() || null,
        amount_claimed: amount,
        payment_date: paymentDate || null,
        status: 'pending_verification',
      });

      if (payErr) {
        // Application exists; payment row failed (e.g. duplicate code)
        setError(
          payErr.code === '23505'
            ? 'This M-Pesa code is already recorded. Application was saved — contact the Treasurer if this is wrong.'
            : `Application saved, but payment record failed: ${payErr.message}`
        );
        setSubmitting(false);
        setDone(true);
        return;
      }
    }

    setSubmitting(false);
    setDone(true);
  };

  if (authLoading || loading) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-gray-500">
        Loading…
      </div>
    );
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
          Your membership request is with the Treasurer for payment review. You will be admitted only
          after payment is verified and leadership approves.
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
            {feeRequired && (
              <p className="mt-1 text-sm text-gray-600">
                Expected fee: KSh {Number(org.membership_fee).toLocaleString()}
              </p>
            )}
          </div>

          <Field
            label="M-Pesa transaction code"
            value={mpesaCode}
            onChange={setMpesaCode}
            required={feeRequired}
            placeholder="e.g. QH7X..."
          />
          <Field
            label="Amount paid (KSh)"
            type="number"
            value={amountClaimed}
            onChange={setAmountClaimed}
            required={feeRequired}
          />
          <Field label="Payment date" type="date" value={paymentDate} onChange={setPaymentDate} />
          <Field label="Name on M-Pesa" value={payerName} onChange={setPayerName} />
          <Field label="Notes" value={notes} onChange={setNotes} textarea />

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
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  textarea?: boolean;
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
        />
      )}
    </label>
  );
}