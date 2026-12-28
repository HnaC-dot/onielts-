"use client";

import { useState } from "react";

export function HomeThumbnail({ src, alt = "" }: { src: string; alt?: string }) {
  const [broken, setBroken] = useState("");
  if (broken === src) return null;
  return (
    // A failed remote cover leaves the title and the underlying subject mark visible.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt={alt} width={480} height={270} loading="lazy" decoding="async"
      className="absolute inset-0 size-full object-cover" onError={() => setBroken(src)} />
  );
}
