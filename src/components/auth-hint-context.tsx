"use client";

import React, { createContext, useContext, useMemo } from "react";

interface AuthHintValue {
  authenticated: boolean;
  ownerId: string;
}

/**
 * Lightweight client hint propagated from RootLayout so catalog widgets like
 * CompletedTestBadge and client-side storage helpers isolate caches by ownerId
 * and skip authenticated-only API fetches for anonymous visitors.
 * Defaults to `{ authenticated: true, ownerId: "guest" }` when rendered outside RootLayout.
 */
const AuthHintContext = createContext<AuthHintValue>({
  authenticated: true,
  ownerId: "guest",
});

export function AuthHintProvider({
  authenticated,
  userId,
  children,
}: {
  authenticated: boolean;
  userId?: string | null;
  children: React.ReactNode;
}) {
  const ownerId =
    authenticated && typeof userId === "string" && userId.trim()
      ? userId.trim()
      : authenticated
      ? "authenticated"
      : "guest";

  const value = useMemo<AuthHintValue>(
    () => ({ authenticated, ownerId }),
    [authenticated, ownerId]
  );

  return (
    <AuthHintContext.Provider value={value}>
      {children}
    </AuthHintContext.Provider>
  );
}

export function useAuthHint(): boolean {
  return useContext(AuthHintContext).authenticated;
}

export function useAuthOwnerId(): string {
  return useContext(AuthHintContext).ownerId;
}
