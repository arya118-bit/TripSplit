'use client';

import { useSyncExternalStore } from 'react';

const emptySubscribe = () => () => {};

/**
 * Returns false on the server and during React's initial hydration pass,
 * then true on the client so timezone-dependent formatting never causes
 * hydration mismatches.
 */
export function useIsClient() {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
}
