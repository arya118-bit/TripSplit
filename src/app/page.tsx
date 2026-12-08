import Link from 'next/link';
import { ArrowRight, Compass, MapPin, Route, Users } from 'lucide-react';

export default function Home() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-600 text-white">
              <Compass className="h-5 w-5" />
            </span>
            <span className="text-lg font-bold tracking-tight">TripSplit</span>
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/login"
              className="rounded-xl px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
            >
              Sign In
            </Link>
            <Link
              href="/trips"
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-700"
            >
              Open Planner
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
            Collaborative Group Travel
          </span>
          <h1 className="mt-4 text-4xl font-bold tracking-tight text-slate-900 sm:text-5xl">
            Plan every stop, travel leg, and shared expense in one place.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-600 sm:text-lg">
            Create trips with your group, insert unlimited intermediate stops, reorder your itinerary, and assign independent travel modes for every journey segment.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              href="/trips"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white shadow-xs transition hover:bg-teal-700"
            >
              Start Planning a Trip
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              Sign In / Create Account
            </Link>
          </div>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <MapPin className="h-6 w-6 text-teal-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">Flexible Stops</h2>
            <p className="mt-1 text-sm text-slate-600">
              Insert intermediate stops anywhere between your origin and destination with arrival, departure, duration, and notes.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <Route className="h-6 w-6 text-teal-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">Per-Leg Travel Modes</h2>
            <p className="mt-1 text-sm text-slate-600">
              Mix Car/Cab, Bus, Train, Flight, Bike/Two-wheeler, and Walking across consecutive legs of the same trip.
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <Users className="h-6 w-6 text-teal-600" />
            <h2 className="mt-3 text-base font-bold text-slate-900">Group Ready</h2>
            <p className="mt-1 text-sm text-slate-600">
              Backed by Supabase PostgreSQL and Row Level Security with unique trip invite codes.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
