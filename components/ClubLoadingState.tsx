import { LoaderCircle } from 'lucide-react';

type ClubLoadingStateProps = {
  label?: string;
  compact?: boolean;
};

export function ClubLoadingState({
  label = 'Loading club...',
  compact = false,
}: ClubLoadingStateProps) {
  if (compact) {
    return (
      <div role="status" aria-live="polite" className="mt-4 space-y-3">
        <div className="flex items-center gap-2 text-sm font-medium text-[#0047B3]">
          <LoaderCircle className="h-4 w-4 animate-spin" />
          {label}
        </div>
        <div className="space-y-2" aria-hidden="true">
          <div className="h-16 animate-pulse rounded-xl bg-blue-50" />
          <div className="h-16 animate-pulse rounded-xl bg-blue-50" />
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="min-h-[50vh] py-8 text-[#001533]"
    >
      <div className="mb-5 flex items-center gap-3 text-sm font-medium text-[#0047B3]">
        <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50">
          <LoaderCircle className="h-5 w-5 animate-spin" />
        </span>
        {label}
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
        {[0, 1, 2].map((item) => (
          <div
            key={item}
            className="h-52 rounded-2xl border border-slate-100 bg-white p-5 shadow-sm"
          >
            <div className="flex gap-4">
              <div className="h-14 w-14 rounded-xl bg-blue-50" />
              <div className="flex-1 space-y-3 pt-1">
                <div className="h-3 w-24 animate-pulse rounded bg-slate-200" />
                <div className="h-5 w-36 animate-pulse rounded bg-slate-200" />
              </div>
            </div>
            <div className="mt-7 space-y-3">
              <div className="h-3 w-full animate-pulse rounded bg-slate-100" />
              <div className="h-3 w-4/5 animate-pulse rounded bg-slate-100" />
              <div className="mt-5 h-10 animate-pulse rounded-xl bg-blue-50" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  );
}
