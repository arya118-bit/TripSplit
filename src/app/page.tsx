import Link from 'next/link';
import { ArrowRight, Compass, MapPin, Route, Scale, Wallet } from 'lucide-react';
import DestinationImage from '@/components/ui/DestinationImage';
import { getDestinationImage, HERO_JOURNEY_IMAGE } from '@/lib/ui/destinationMedia';

const FEATURED_DESTINATIONS = [
  {
    title: 'Misty Highlands',
    region: 'Ooty · Munnar · Coorg',
    caption: 'Organize multi-day hill itineraries with day-by-day sightseeing nested inside each city.',
    seed: 'ooty',
  },
  {
    title: 'Heritage Courtyards',
    region: 'Mysore · Jaipur · Hampi',
    caption: 'Connect palaces, markets, and local cafes while tracking every shared ticket and meal.',
    seed: 'mysore',
  },
  {
    title: 'Coastal Roads',
    region: 'Konkan · Goa · Gokarna',
    caption: 'Plan road legs by car, train, or ferry and link fuel or tolls directly to each travel leg.',
    seed: 'goa',
  },
  {
    title: 'Alpine Retreats',
    region: 'Kashmir · Himachal · Lakes',
    caption: 'Balance advance hotel bookings with daily expenses and settle up in minimal transfers.',
    seed: 'lake',
  },
];

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-[#F7F4EC] text-[#252B28]">
      {/* Top Bar (3-zone editorial contract) */}
      <header className="sticky top-0 z-30 border-b border-[#E4DED0] bg-[#F7F4EC]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-5 py-4 sm:px-8">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 whitespace-nowrap text-[#173D32]"
          >
            <Compass className="h-5 w-5" />
            <span className="font-editorial text-xl tracking-tight">TripSplit</span>
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-[#5A635E] md:flex">
            <a href="#destinations" className="whitespace-nowrap shrink-0 transition hover:text-[#173D32]">
              Destinations
            </a>
            <a href="#itinerary" className="whitespace-nowrap shrink-0 transition hover:text-[#173D32]">
              Itinerary
            </a>
            <a href="#fairness" className="whitespace-nowrap shrink-0 transition hover:text-[#173D32]">
              Fairness
            </a>
          </nav>

          <div className="flex shrink-0 items-center gap-3">
            <Link
              href="/login"
              className="whitespace-nowrap shrink-0 px-3 py-2 text-sm font-medium text-[#252B28] transition hover:text-[#173D32]"
            >
              Sign In
            </Link>
            <Link
              href="/trips"
              className="inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-lg bg-[#173D32] px-4 py-2 text-sm font-semibold text-[#F7F4EC] transition hover:bg-[#102B23]"
            >
              Open Trips
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-7xl px-5 pt-10 pb-14 sm:px-8 sm:pt-14 sm:pb-20">
          <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="flex flex-col justify-center lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#8F431F]">
                Group Travel &amp; Shared Ledger
              </p>
              <h1 className="font-editorial mt-3 text-4xl leading-[1.08] text-[#173D32] sm:text-5xl lg:text-[3.4rem]">
                Where are we going next?
              </h1>
              <p className="mt-5 max-w-lg text-base leading-relaxed text-[#5A635E]">
                Design multi-city routes with day-wise sightseeing nested inside every destination,
                connect shared expenses to stops and travel legs, and settle balances with complete
                transparency.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link
                  href="/trips"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#173D32] px-5 py-3 text-sm font-semibold text-[#F7F4EC] transition hover:bg-[#102B23]"
                >
                  Create New Trip
                  <ArrowRight className="h-4 w-4" />
                </Link>
                <Link
                  href="/demo"
                  className="inline-flex items-center gap-2 rounded-lg border border-[#D9D2C4] bg-white px-5 py-3 text-sm font-semibold text-[#252B28] transition hover:border-[#173D32]/40 hover:bg-[#F0ECE1]"
                >
                  Explore Sample Demo
                </Link>
              </div>
              <p className="mt-3 text-xs text-[#5A635E]">
                Have a group invite code?{' '}
                <Link
                  href="/login"
                  className="font-semibold text-[#173D32] underline decoration-[#EBA77E] underline-offset-4 hover:text-[#102B23]"
                >
                  Sign in to join your trip
                </Link>
              </p>
            </div>

            <div className="lg:col-span-7">
              <DestinationImage
                src={HERO_JOURNEY_IMAGE.src}
                alt="Scenic coastal mountain road at golden hour"
                className="aspect-[16/10] w-full rounded-2xl border border-[#E4DED0] shadow-sm lg:h-full"
                imgClassName="transition-transform duration-500 hover:scale-[1.02]"
              >
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#102B23]/75 via-[#102B23]/15 to-transparent" />
                <div className="absolute right-6 bottom-5 left-6 flex flex-wrap items-end justify-between gap-4 text-[#F7F4EC]">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-[#D5E4D4]">
                      Editorial Route Planning
                    </p>
                    <p className="font-editorial mt-1 text-2xl sm:text-3xl">
                      Every city, leg, and expense in harmony.
                    </p>
                  </div>
                </div>
              </DestinationImage>
            </div>
          </div>
        </section>

        {/* Destination Photography Showcase */}
        <section
          id="destinations"
          className="border-t border-[#E4DED0] bg-white py-14 sm:py-18"
        >
          <div className="mx-auto max-w-7xl px-5 sm:px-8">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#5A635E]">
                  Crafted for Real Journeys
                </p>
                <h2 className="font-editorial mt-2 text-3xl text-[#173D32] sm:text-4xl">
                  Designed for every kind of itinerary
                </h2>
              </div>
              <Link
                href="/trips"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#173D32] underline decoration-[#EBA77E] underline-offset-4 transition hover:text-[#102B23]"
              >
                Open Trip Workspace
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {FEATURED_DESTINATIONS.map((item) => {
                const media = getDestinationImage(item.seed);
                return (
                  <Link
                    key={item.title}
                    href="/trips"
                    className="group relative overflow-hidden rounded-xl border border-[#E4DED0] bg-[#173D32]"
                  >
                    <DestinationImage
                      src={media.image.src}
                      alt={media.alt}
                      className="aspect-[3/4] w-full"
                      imgClassName="transition-transform duration-500 group-hover:scale-105"
                    >
                      <div className="absolute inset-0 bg-gradient-to-t from-[#102B23]/90 via-[#102B23]/30 to-transparent" />
                      <div className="absolute inset-x-4 bottom-4 text-[#F7F4EC]">
                        <p className="text-[11px] font-medium tracking-wide text-[#D5E4D4]">
                          {item.region}
                        </p>
                        <h3 className="font-editorial mt-1 text-xl">{item.title}</h3>
                        <p className="mt-1.5 text-xs leading-relaxed text-[#F7F4EC]/85">
                          {item.caption}
                        </p>
                      </div>
                    </DestinationImage>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        {/* Architecture Highlights */}
        <section id="itinerary" className="mx-auto max-w-7xl px-5 py-14 sm:px-8 sm:py-18">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
            <div className="rounded-xl border border-[#E4DED0] bg-white p-6">
              <MapPin className="h-5 w-5 text-[#173D32]" />
              <h3 className="font-editorial mt-4 text-2xl text-[#252B28]">
                Hierarchical City Routes
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5A635E]">
                Main destinations form your intercity timeline while sightseeing spots, cafés, and
                activities stay neatly organized day-by-day underneath each city.
              </p>
            </div>

            <div className="rounded-xl border border-[#E4DED0] bg-white p-6">
              <Wallet className="h-5 w-5 text-[#173D32]" />
              <h3 className="font-editorial mt-4 text-2xl text-[#252B28]">
                Destination-Linked Expenses
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5A635E]">
                Associate stays, meals, or travel tickets directly with a destination stop or
                route leg to see where every rupee goes across your trip.
              </p>
            </div>

            <div id="fairness" className="rounded-xl border border-[#E4DED0] bg-white p-6">
              <Scale className="h-5 w-5 text-[#173D32]" />
              <h3 className="font-editorial mt-4 text-2xl text-[#252B28]">
                Explainable Fairness
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[#5A635E]">
                Inspect exact paid totals, consumed shares, included and excluded expenses for
                every traveler, and settle in the fewest transfers.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-[#E4DED0] bg-[#F7F4EC] py-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 text-xs text-[#5A635E] sm:px-8">
          <span className="inline-flex items-center gap-2 font-medium text-[#173D32]">
            <Route className="h-3.5 w-3.5" />
            TripSplit
          </span>
          <span>Collaborative itineraries, destination spending &amp; deterministic settlements.</span>
        </div>
      </footer>
    </div>
  );
}
