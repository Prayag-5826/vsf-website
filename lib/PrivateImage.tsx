'use client';

/**
 * lib/PrivateImage.tsx
 *
 * Shows an image that is stored privately (private://bucket/path).
 * It asks the server for a temporary link, keeps it for 4 minutes so a list of
 * guards does not ask again and again, and falls back to `fallback` while loading,
 * when there is no image, or if the link cannot be created.
 * Old https:// links are shown as they are.
 */

import React, { useEffect, useState } from 'react';
import { getPrivateFileUrl, parsePrivateRef } from './privateFiles';

const TTL_MS = 4 * 60 * 1000;
const cache = new Map<string, { url: string; at: number }>();
const pending = new Map<string, Promise<string>>();

async function signedUrlFor(ref: string): Promise<string> {
  const parsed = parsePrivateRef(ref);
  if (!parsed) return ref;

  const hit = cache.get(ref);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.url;

  const running = pending.get(ref);
  if (running) return running;

  const p = getPrivateFileUrl(parsed.bucket, parsed.path)
    .then((url) => {
      cache.set(ref, { url, at: Date.now() });
      return url;
    })
    .finally(() => {
      pending.delete(ref);
    });
  pending.set(ref, p);
  return p;
}

export function usePrivateUrl(src?: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!src) {
      setUrl(null);
      return;
    }
    if (!parsePrivateRef(src)) {
      setUrl(src);
      return;
    }
    signedUrlFor(src)
      .then((u) => {
        if (!cancelled) setUrl(u);
      })
      .catch(() => {
        if (!cancelled) setUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [src]);

  return url;
}

interface PrivateImageProps {
  src?: string | null;
  alt: string;
  className?: string;
  fallback?: React.ReactNode;
}

export default function PrivateImage({ src, alt, className, fallback }: PrivateImageProps) {
  const url = usePrivateUrl(src);
  if (!url) return <>{fallback ?? null}</>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt={alt} className={className} />;
}
