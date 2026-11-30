"use client";

import { useSyncExternalStore } from "react";

const emptySubscribe = () => () => {};

/**
 * True once hydrated on the client, false during SSR and the first client render.
 * Lets a component derive timezone/localStorage-dependent values during render
 * (after mount) without a setState-in-effect.
 */
export function useIsClient(): boolean {
  return useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
}

/**
 * Renders children only after hydration on the client. Used to avoid Recharts'
 * ResponsiveContainer measuring a 0x0 box during SSR. Implemented with
 * useSyncExternalStore so there's no setState-in-effect.
 */
export function ClientOnly({
  children,
  fallback = null,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const isServer = useSyncExternalStore(
    emptySubscribe,
    () => false,
    () => true
  );
  return <>{isServer ? fallback : children}</>;
}
