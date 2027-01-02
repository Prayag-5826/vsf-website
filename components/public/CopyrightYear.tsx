'use client';

import { useEffect, useState } from 'react';

export default function CopyrightYear() {
  const [year, setYear] = useState(() => new Date().getFullYear());

  // Pre-rendered HTML holds the build year; refresh it in the browser
  useEffect(() => {
    setYear(new Date().getFullYear());
  }, []);

  // key forces a fresh text node if the server and browser years differ
  return (
    <span key={year} suppressHydrationWarning>
      {year}
    </span>
  );
}
