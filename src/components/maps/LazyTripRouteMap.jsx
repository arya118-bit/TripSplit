'use client';

import dynamic from 'next/dynamic';
import { Loader2, Navigation } from 'lucide-react';

const DynamicTripRouteMap = dynamic(() => import('./TripRouteMap'), {
  ssr: false,
  loading: () => (
    <div className="overflow-hidden rounded-2xl border border-[#E4DED0] bg-white shadow-2xs">
      <div className="flex items-center justify-between border-b border-[#ECE6D8] px-4 py-2.5 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-[#252B28]">
          <Navigation className="h-3.5 w-3.5 text-[#173D32]" />
          Interactive Route Map
        </span>
        <span className="inline-flex items-center gap-1 text-[#616A65]">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#173D32]" />
          Loading map...
        </span>
      </div>
      <div className="flex h-[360px] w-full items-center justify-center bg-[#EFECE3] sm:h-[420px]">
        <div className="flex items-center gap-2 rounded-xl border border-[#DFD8C8] bg-white px-3.5 py-2 text-xs font-medium text-[#252B28] shadow-2xs">
          <Loader2 className="h-4 w-4 animate-spin text-[#173D32]" />
          Initializing OpenStreetMap view...
        </div>
      </div>
    </div>
  ),
});

export default function LazyTripRouteMap(props) {
  return <DynamicTripRouteMap {...props} />;
}
