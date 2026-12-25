/**
 * lib/guardPrint.ts
 *
 * Shared printing helpers: company details, HTML escaping, date format, and sending an HTML
 * document to the printer through a hidden frame (no pop-up window, so pop-up blockers cannot interfere).
 */

export interface PrintCompany {
  name: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  psara: string;
  director: string;
  logo: string;
}

/** Used when the settings table cannot be read. */
export const DEFAULT_COMPANY: PrintCompany = {
  name: 'Vidhya Security Force & Housekeeping Services',
  address: '012 A Block, Treasure Town, Indore - 452012 (M.P.)',
  phone: '9826259020 / 9229678188',
  email: 'contact@vidhyasecurityforce.in',
  website: 'vidhyasecurityforce.in',
  psara: 'PSA/L/74/MP/2023/FEB/3/425', // keep in step with Settings -> PSARA licence
  director: '',
  logo: '/assets/img/logo/logo.png'
};

export interface PrintCredentials {
  login_id: string;
  mobile: string;
  pin: string;
}

export interface PrintDocItem {
  label: string;
  received: boolean;
}

export const esc = (v: unknown): string =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

/** 2026-12-09 -> 09/12/2026 */
export const fmtDate = (iso?: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};

/** Prints an HTML document through a hidden iframe once its images have loaded. */
export function printHtmlDocument(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement('iframe');
    iframe.setAttribute('aria-hidden', 'true');
    iframe.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden;';
    document.body.appendChild(iframe);

    const win = iframe.contentWindow;
    const doc = iframe.contentDocument || win?.document;
    if (!win || !doc) {
      iframe.remove();
      reject(new Error('Could not open the print preview.'));
      return;
    }

    let removed = false;
    const cleanup = () => {
      if (removed) return;
      removed = true;
      iframe.remove();
    };
    win.onafterprint = () => setTimeout(cleanup, 500);
    setTimeout(cleanup, 5 * 60 * 1000); // safety net

    doc.open();
    doc.write(html);
    doc.close();

    const waits = Array.from(doc.images).map((img) =>
      img.complete
        ? Promise.resolve()
        : new Promise<void>((r) => {
            img.onload = () => r();
            img.onerror = () => r();
          })
    );
    Promise.all(waits).then(() => {
      setTimeout(() => {
        try {
          win.focus();
          win.print();
          resolve();
        } catch (e: any) {
          cleanup();
          reject(new Error(e?.message || 'Printing failed.'));
        }
      }, 200);
    });
  });
}
