export default function TripWorkspaceLoading() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      <div className="hidden space-y-3 lg:col-span-3 lg:block">
        <div className="h-64 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
      </div>
      <div className="space-y-6 lg:col-span-9">
        <div className="h-52 animate-pulse rounded-2xl border border-[#E4DED0] bg-[#EFECE3]" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="h-24 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
          <div className="h-24 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
          <div className="h-24 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
          <div className="h-24 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-[#E4DED0] bg-[#EFECE3]" />
      </div>
    </div>
  );
}
