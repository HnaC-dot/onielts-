"use client";

import React, { createContext, useContext } from "react";

/**
 * Lightweight client hint propagated from RootLayout so catalog widgets like
 * CompletedTestBadge skip authenticated-only API fetches for anonymous visitors.
 * Defaults to `true` when rendered outside RootLayout (e.g. isolated component tests).
 */
const AuthHintContext = createContext<boolean>(true);

export function AuthHintProvider({
  authenticated,
  children,
}: {
  authenticated: boolean;
  children: React.ReactNode;
}) {
  return (
    <AuthHintContext.Provider value={authenticated}>
      {children}
    </AuthHintContext.Provider>
  );
}

export function useAuthHint(): boolean {
  return useContext(AuthHintContext);
}
