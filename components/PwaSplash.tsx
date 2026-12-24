'use client';

import { useEffect, useState } from 'react';

/** Loading screen for the installed app only. In a normal browser tab CSS keeps it hidden. */
export default function PwaSplash() {
  const [done, setDone] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setDone(true), 600);
    return () => clearTimeout(t);
  }, []);

  if (done) return null;

  return (
    <div className="vsf-splash" role="status">
      <style>{`
        .vsf-splash { display: none; }
        @media screen and (display-mode: standalone) {
          .vsf-splash {
            position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column;
            align-items: center; justify-content: center; gap: 12px; background: #ffffff;
          }
        }
      `}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon-512.png" alt="" width={160} height={160} />
      <p style={{ margin: 0, fontWeight: 800, fontSize: 20, letterSpacing: 2, color: '#b30d0d' }}>VSF PANEL</p>
      <p style={{ margin: 0, fontSize: 14, color: '#64748b' }}>Loading...</p>
    </div>
  );
}
