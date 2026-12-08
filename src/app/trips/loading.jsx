export default function TripsLoading() {
  return (
    <div className="space-y-8">
      <div className="h-64 animate-pulse rounded-2xl border border-[#E4DED0] bg-[#EFECE3]" />

      <div className="h-14 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <div className="h-80 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
        <div className="h-80 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
        <div className="h-80 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
      </div>
    </div>
  );
}
