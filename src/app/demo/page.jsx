import { Suspense } from 'react';
import DemoTripWorkspace from '@/components/demo/DemoTripWorkspace';

export const metadata = {
  title: 'Sample Demo Trip — TripSplit',
  description:
    'Interactive sample trip showcasing TripSplit multi-stop itineraries, nested sightseeing, Smart Budget Pulse, Fairness Ledger, and Trip Wrapped.',
};

async function DemoLoader({ searchParams }) {
  const params = (await searchParams) || {};
  const tab = typeof params.tab === 'string' ? params.tab : 'overview';
  return <DemoTripWorkspace initialTab={tab} />;
}

export default function DemoPage({ searchParams }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#F7F4EC] p-8">
          <div className="mx-auto max-w-7xl space-y-6">
            <div className="h-12 w-64 animate-pulse rounded-xl bg-[#EFECE3]" />
            <div className="h-56 w-full animate-pulse rounded-3xl bg-[#EFECE3]" />
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <div className="h-28 animate-pulse rounded-2xl bg-[#EFECE3]" />
              <div className="h-28 animate-pulse rounded-2xl bg-[#EFECE3]" />
              <div className="h-28 animate-pulse rounded-2xl bg-[#EFECE3]" />
              <div className="h-28 animate-pulse rounded-2xl bg-[#EFECE3]" />
            </div>
          </div>
        </div>
      }
    >
      <DemoLoader searchParams={searchParams} />
    </Suspense>
  );
}
