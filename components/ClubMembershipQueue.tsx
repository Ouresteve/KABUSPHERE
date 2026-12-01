'use client';

import { useCallback, useEffect, useState } from 'react';
import { Check, X } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type QueueKind = 'payments' | 'admissions';

type MembershipApplication = {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  student_id: string | null;
  course: string | null;
  year_of_study: string | null;
  notes: string;
  created_at: string;
};

type MembershipPayment = {
  id: string;
  membership_application_id: string;
  mpesa_code: string;
  payer_mpesa_name: string | null;
  amount_claimed: number;
  amount_verified: number | null;
  payment_date: string | null;
  created_at: string;
};

type QueueItem = MembershipApplication & {
  payment: MembershipPayment | null;
};

type VerifiedPayment = {
  membership_application_id: string;
  amount_verified: number | null;
};

export function ClubMembershipQueue({
  organizationId,
  kind,
}: {
  organizationId: string;
  kind: QueueKind;
}) {
  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [verifiedAmounts, setVerifiedAmounts] = useState<Record<string, string>>({});

  const loadQueue = useCallback(async () => {
    setLoading(true);
    setError('');

    if (kind === 'payments') {
      const { data: paymentsData, error: paymentsError } = await supabase
        .from('club_payment_records')
        .select(
          'id, membership_application_id, mpesa_code, payer_mpesa_name, amount_claimed, amount_verified, payment_date, created_at',
        )
        .eq('organization_id', organizationId)
        .eq('purpose', 'membership')
        .eq('status', 'pending_verification')
        .order('created_at', { ascending: true });

      if (paymentsError) {
        setError(paymentsError.message);
        setItems([]);
        setLoading(false);
        return;
      }

      const payments = (paymentsData || []) as MembershipPayment[];
      const applicationIds = Array.from(
        new Set(
          payments
            .map((payment) => payment.membership_application_id)
            .filter((id): id is string => Boolean(id)),
        ),
      );

      if (applicationIds.length === 0) {
        if (payments.length > 0) {
          setError('Pending membership payments have no linked application. Contact the platform administrator.');
        }
        setItems([]);
        setLoading(false);
        return;
      }

      const { data: applicationsData, error: applicationsError } = await supabase
        .from('club_membership_applications')
        .select(
          'id, full_name, email, phone, student_id, course, year_of_study, notes, created_at',
        )
        .in('id', applicationIds);

      if (applicationsError) {
        setError(applicationsError.message);
        setItems([]);
        setLoading(false);
        return;
      }

      const applications = (applicationsData || []) as MembershipApplication[];
      const applicationsById = new Map(applications.map((application) => [application.id, application]));
      const nextItems = payments.flatMap((payment) => {
        const application = applicationsById.get(payment.membership_application_id);
        return application ? [{ ...application, payment }] : [];
      });

      if (nextItems.length !== payments.length) {
        setError('Some pending payments have no readable membership application. Contact the platform administrator.');
      }
      setItems(nextItems);
      setVerifiedAmounts(
        Object.fromEntries(
          nextItems.map((item) => [item.payment!.id, String(item.payment!.amount_claimed)]),
        ),
      );
      setLoading(false);
      return;
    }

    const { data: applicationsData, error: applicationsError } = await supabase
      .from('club_membership_applications')
      .select(
        'id, full_name, email, phone, student_id, course, year_of_study, notes, created_at',
      )
      .eq('organization_id', organizationId)
      .eq('status', 'pending_admin')
      .order('created_at', { ascending: true });

    if (applicationsError) {
      setError(applicationsError.message);
      setItems([]);
      setLoading(false);
      return;
    }

    const applications = (applicationsData || []) as MembershipApplication[];
    if (applications.length === 0) {
      setItems([]);
      setLoading(false);
      return;
    }

    const { data: paymentsData, error: paymentsError } = await supabase
      .from('club_payment_records')
      .select('membership_application_id, amount_verified')
      .eq('organization_id', organizationId)
      .eq('purpose', 'membership')
      .eq('status', 'verified')
      .in(
        'membership_application_id',
        applications.map((application) => application.id),
      );

    if (paymentsError) {
      setError(paymentsError.message);
      setItems([]);
      setLoading(false);
      return;
    }

    const verifiedByApplication = new Map<string, number>();
    for (const payment of (paymentsData || []) as VerifiedPayment[]) {
      const amount = Number(payment.amount_verified || 0);
      verifiedByApplication.set(
        payment.membership_application_id,
        (verifiedByApplication.get(payment.membership_application_id) || 0) + amount,
      );
    }

    setItems(
      applications.map((application) => ({
        ...application,
        payment: verifiedByApplication.has(application.id)
          ? {
              id: '',
              membership_application_id: application.id,
              mpesa_code: '',
              payer_mpesa_name: null,
              amount_claimed: 0,
              amount_verified: verifiedByApplication.get(application.id) || 0,
              payment_date: null,
              created_at: application.created_at,
            }
          : null,
      })),
    );
    setLoading(false);
  }, [kind, organizationId]);

  useEffect(() => {
    void Promise.resolve().then(loadQueue);
  }, [loadQueue]);

  const reviewPayment = async (item: QueueItem, decision: 'verified' | 'rejected') => {
    if (!item.payment) return;

    const amount = Number(verifiedAmounts[item.payment.id]);
    if (decision === 'verified' && (!Number.isFinite(amount) || amount <= 0)) {
      setError('Enter the amount confirmed from the M-Pesa statement.');
      return;
    }

    setBusyId(item.id);
    setError('');
    setNotice('');
    const { error: reviewError } = await supabase.rpc('review_club_membership_payment', {
      p_application_id: item.id,
      p_decision: decision,
      p_amount_verified: decision === 'verified' ? amount : null,
      p_note: notes[item.id] || '',
    });

    if (reviewError) {
      setError(reviewError.message);
      setBusyId('');
      return;
    }

    setNotice(
      decision === 'verified'
        ? 'Payment verified. The application is now waiting for administrator admission.'
        : 'Payment rejected. The applicant was not admitted.',
    );
    await loadQueue();
    setBusyId('');
  };

  const reviewAdmission = async (item: QueueItem, decision: 'admit' | 'reject') => {
    setBusyId(item.id);
    setError('');
    setNotice('');
    const { error: reviewError } = await supabase.rpc('review_club_membership_admission', {
      p_application_id: item.id,
      p_decision: decision,
      p_note: notes[item.id] || '',
    });

    if (reviewError) {
      setError(reviewError.message);
      setBusyId('');
      return;
    }

    setNotice(decision === 'admit' ? 'Applicant admitted as a club member.' : 'Application declined.');
    await loadQueue();
    setBusyId('');
  };

  return (
    <section className="space-y-4">
      {error && (
        <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
          {notice}
        </p>
      )}

      <div className="rounded-2xl bg-white p-5 shadow-sm">
        <h2 className="font-bold">
          {kind === 'payments' ? 'Membership payment verification' : 'Admission decisions'}
        </h2>
        <p className="mt-1 text-sm text-gray-500">
          {kind === 'payments'
            ? 'Compare each M-Pesa reference with the club statement. A submitted code is not proof of payment.'
            : 'Only applications with verified payment, or clubs with no membership fee, appear here.'}
        </p>

        {loading ? (
          <div className="mt-4 space-y-3" role="status" aria-label="Loading queue">
            <div className="h-24 animate-pulse rounded-xl bg-blue-50" />
            <div className="h-24 animate-pulse rounded-xl bg-blue-50" />
          </div>
        ) : items.length === 0 ? (
          <p className="mt-4 text-sm text-gray-500">
            {kind === 'payments' ? 'No payments need verification.' : 'No applications need an admission decision.'}
          </p>
        ) : (
          <ul className="mt-4 divide-y">
            {items.map((item) => (
              <li key={item.id} className="py-4 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#001533]">{item.full_name}</p>
                    <p className="text-sm text-gray-600">{item.email}</p>
                    <p className="mt-1 text-xs text-gray-500">
                      {[item.student_id, item.course, item.year_of_study].filter(Boolean).join(' · ') || 'No student details provided'}
                    </p>
                    {item.phone && <p className="text-xs text-gray-500">{item.phone}</p>}
                    <p className="mt-2 text-xs text-gray-500">
                      Applied {new Date(item.created_at).toLocaleDateString('en-KE', {
                        day: 'numeric',
                        month: 'short',
                        year: 'numeric',
                      })}
                    </p>
                    {item.notes && (
                      <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{item.notes}</p>
                    )}
                  </div>
                </div>

                {kind === 'payments' && item.payment && (
                  <div className="mt-3 rounded-xl bg-[#F8FAFC] p-3 text-sm">
                    <p>
                      M-Pesa code: <span className="font-mono font-semibold">{item.payment.mpesa_code}</span>
                    </p>
                    <p className="mt-1">
                      Claimed: KSh {Number(item.payment.amount_claimed).toLocaleString('en-KE')}
                      {item.payment.payment_date && ` · ${item.payment.payment_date}`}
                    </p>
                    {item.payment.payer_mpesa_name && (
                      <p className="mt-1 text-gray-600">Name on M-Pesa: {item.payment.payer_mpesa_name}</p>
                    )}
                    <label className="mt-3 block text-xs font-semibold text-gray-700">
                      Amount confirmed (KSh)
                      <input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={verifiedAmounts[item.payment.id] || ''}
                        onChange={(event) =>
                          setVerifiedAmounts((current) => ({
                            ...current,
                            [item.payment!.id]: event.target.value,
                          }))
                        }
                        className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-[#001533]"
                      />
                    </label>
                  </div>
                )}
                {kind === 'admissions' && item.payment?.amount_verified != null && (
                  <p className="mt-3 rounded-xl bg-green-50 p-3 text-sm font-medium text-green-800">
                    Treasurer-verified payment: KSh {Number(item.payment.amount_verified).toLocaleString('en-KE')}
                  </p>
                )}

                <label className="mt-3 block text-xs font-semibold text-gray-700">
                  {kind === 'payments' ? 'Treasurer note (optional)' : 'Administrator note (optional)'}
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={notes[item.id] || ''}
                    onChange={(event) =>
                      setNotes((current) => ({ ...current, [item.id]: event.target.value }))
                    }
                    className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm font-normal text-[#001533]"
                  />
                </label>

                <div className="mt-3 flex flex-wrap gap-2">
                  {kind === 'payments' ? (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void reviewPayment(item, 'verified')}
                        className="inline-flex items-center gap-1 rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        <Check className="h-4 w-4" />
                        {busyId === item.id ? 'Saving…' : 'Verify payment'}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void reviewPayment(item, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="h-4 w-4" />
                        Reject payment
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void reviewAdmission(item, 'admit')}
                        className="inline-flex items-center gap-1 rounded-xl bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
                      >
                        <Check className="h-4 w-4" />
                        Admit member
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyId)}
                        onClick={() => void reviewAdmission(item, 'reject')}
                        className="inline-flex items-center gap-1 rounded-xl border border-red-200 px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                      >
                        <X className="h-4 w-4" />
                        Decline application
                      </button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
