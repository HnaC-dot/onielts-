"use client";

import { createContext, useContext, type ComponentProps } from "react";

export const AdminTitleContext = createContext<string | null>(null);

/** Use the configured VI/EN menu label for an exact route, and the local title otherwise. */
export function AdminTitle({ children, ...props }: ComponentProps<"h1">) {
  const title = useContext(AdminTitleContext);
  return <h1 {...props}>{title || children}</h1>;
}
