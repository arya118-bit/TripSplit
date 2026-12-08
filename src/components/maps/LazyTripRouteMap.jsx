'use client';

import dynamic from 'next/dynamic';
import { Loader2, Navigation } from 'lucide-react';

const DynamicTripRouteMap = dynamic(() => import('./TripRouteMap'), {
  ssr: false,
  loading: () => (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xs">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-800">
          <Navigation className="h-3.5 w-3.5 text-teal-600" />
          Interactive Route Map
        </span>
        <span className="inline-flex items-center gap-1 text-slate-500">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-teal-600" />
          Loading map...
        </span>
      </div>
      <div className="flex h-[360px] w-full items-center justify-center bg-slate-100 sm:h-[420px]">
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-600 shadow-2xs">
          <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
          Initializing OpenStreetMap view...
        </div>
      </div>
    </div>
  ),
});

export default function LazyTripRouteMap(props) {
  return <DynamicTripRouteMap {...props} />;
}
