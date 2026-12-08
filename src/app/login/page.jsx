import { Suspense } from 'react';
import Link from 'next/link';
import { connection } from 'next/server';
import { ArrowLeft, Compass } from 'lucide-react';
import { getSupabaseConfig, isSupabaseConfigured } from '@/lib/supabase/config';
import AuthForm from '@/components/auth/AuthForm';
import DestinationImage from '@/components/ui/DestinationImage';
import { HERO_JOURNEY_IMAGE } from '@/lib/ui/destinationMedia';

async function LoginContent({ searchParams }) {
  await connection();
  const params = await searchParams;
  const rawNext = typeof params?.next === 'string' ? params.next : '/trips';
  const nextPath =
    rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/trips';

  const rawError =
    typeof params?.error_description === 'string'
      ? params.error_description
      : typeof params?.error === 'string'
      ? params.error
      : '';

  const initialError =
    rawError === 'auth_callback_failed'
      ? 'Email confirmation or sign-in link failed or expired. Please sign in or request a new confirmation email.'
      : rawError;

  const supabaseConfigured = isSupabaseConfigured();
  const runtimeSupabaseConfig = supabaseConfigured ? getSupabaseConfig() : null;

  return (
    <AuthForm
      nextPath={nextPath}
      initialError={initialError}
      supabaseConfigured={supabaseConfigured}
      runtimeSupabaseConfig={runtimeSupabaseConfig}
    />
  );
}

export default function LoginPage({ searchParams }) {
  return (
    <div className="min-h-screen bg-[#F7F4EC] text-[#252B28] lg:grid lg:grid-cols-12">
      {/* Editorial Photography Panel */}
      <div className="relative hidden lg:col-span-6 lg:block">
        <DestinationImage
          src={HERO_JOURNEY_IMAGE.src}
          alt="Coastal mountain highway overlooking emerald slopes"
          className="h-full w-full"
        >
          <div className="absolute inset-0 bg-gradient-to-t from-[#102B23]/85 via-[#102B23]/30 to-[#102B23]/20" />
          <div className="absolute inset-x-10 top-10 flex items-center justify-between text-[#F7F4EC]">
            <Link href="/" className="inline-flex items-center gap-2 font-editorial text-2xl">
              <Compass className="h-5 w-5 text-[#D5E4D4]" />
              TripSplit
            </Link>
          </div>
          <div className="absolute inset-x-10 bottom-12 max-w-md text-[#F7F4EC]">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#D5E4D4]">
              Collaborative Journeys
            </p>
            <h2 className="font-editorial mt-2 text-4xl leading-tight">
              Plan together, travel lightly, settle transparently.
            </h2>
          </div>
        </DestinationImage>
      </div>

      {/* Sign-In Form Panel */}
      <div className="flex min-h-screen flex-col items-center justify-center px-5 py-12 lg:col-span-6">
        <div className="w-full max-w-md">
          <Link
            href="/"
            className="mb-6 inline-flex items-center gap-1.5 text-sm font-medium text-[#5A635E] transition hover:text-[#173D32]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to home
          </Link>

          <Suspense
            fallback={
              <div className="h-96 w-full animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
            }
          >
            <LoginContent searchParams={searchParams} />
          </Suspense>

          <p className="mt-5 text-center text-xs text-[#5A635E]">
            Evaluating TripSplit?{' '}
            <Link
              href="/demo"
              className="font-semibold text-[#173D32] underline decoration-[#EBA77E] underline-offset-4 hover:text-[#102B23]"
            >
              Open the interactive sample trip →
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
