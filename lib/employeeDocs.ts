/**
 * lib/employeeDocs.ts
 *
 * Builds the printable employee document pack (A4) in English, Hindi, or both side by side:
 *   1 Employee Registration Form   2 Appointment Letter   3 Terms of Service & Duty Rules
 *   4 Undertaking & Acceptance     5 Uniform & Property Issue Receipt
 *
 * Company rules that may change live in POLICY below. Legal references were checked against the
 * Labour Codes in force from 21 Nov 2025 (Code on Wages, 2019 s.17-21; Central Rules notified 8 May 2026).
 * These documents are a drafting aid, not legal advice: have your labour-law consultant approve the text
 * and the appointment-letter particulars against the prescribed format before first use.
 */

import { DEFAULT_COMPANY, esc, fmtDate, type PrintCompany, type PrintCredentials, type PrintDocItem } from './guardPrint';
import { roleText, type GuardProfile } from './guardTypes';

export type DocLang = 'en' | 'hi' | 'both';
export type DocKey = 'registration' | 'appointment' | 'terms' | 'undertaking' | 'uniform';

export const DOC_OPTIONS: { key: DocKey; en: string; hi: string; note: string }[] = [
  { key: 'registration', en: 'Employee Registration Form', hi: 'कर्मचारी पंजीकरण फॉर्म', note: 'Personal details, family/nominee, declaration, signatures' },
  { key: 'appointment', en: 'Appointment Letter', hi: 'नियुक्ति पत्र', note: 'Designation, wage, hours, probation, notice period' },
  { key: 'terms', en: 'Terms of Service & Duty Rules', hi: 'सेवा शर्तें एवं ड्यूटी नियम', note: 'Conduct, SOPs, wages, discipline (role-specific)' },
  { key: 'undertaking', en: 'Undertaking & Acceptance', hi: 'स्वीकृति पत्र', note: 'Employee undertaking with witnesses and thumb impression' },
  { key: 'uniform', en: 'Uniform & Property Issue Receipt', hi: 'वर्दी एवं सामग्री प्राप्ति रसीद', note: 'Items issued, size, return undertaking' }
];

/** Company rules used in the text. Change a value here and every document follows. */
export const POLICY = {
  RETIREMENT_AGE: 58,
  PROBATION_MONTHS: 3,
  PROBATION_MAX_MONTHS: 6,
  PROBATION_NOTICE_DAYS: 7,
  NOTICE_DAYS: 15,
  NOTICE_DAYS_SENIOR: 30, // supervisors and gunmen
  ABSENCE_ABANDON_DAYS: 7,
  REPORT_EARLY_MINUTES: 15,
  LEAVE_APPLY_DAYS: 7,
  CHANGE_REPORT_DAYS: 7,
  WAGE_DAY: 7, // wages paid by the 7th of the next month (Code on Wages, 2019, s.17)
  FINE_CAP_PCT: 3, // Code on Wages, 2019, s.19
  DEDUCTION_CAP_PCT: 50, // Code on Wages, 2019, s.18
  JURISDICTION_EN: 'Indore, Madhya Pradesh',
  JURISDICTION_HI: 'इंदौर, मध्य प्रदेश',
  COMPANY_NAME_HI: 'विद्या सिक्योरिटी फोर्स एंड हाउसकीपिंग सर्विसेज',
  EMERGENCY: { police: '112', fire: '101', ambulance: '108' }
} as const;

type Tx = { en: string; hi: string };

export interface EmployeePackOptions {
  lang: DocLang;
  docs: DocKey[];
  company: PrintCompany;
  guard: GuardProfile;
  photoSrc?: string | null;
  /** Documents received (for the checklist). */
  docItems: PrintDocItem[];
  loginId?: string | null;
  /** When given, a tear-off login slip is printed at the end of the registration form. */
  credentials?: PrintCredentials | null;
  /** yyyy-mm-dd; defaults to today */
  issueDate?: string;
}

/* ------------------------------------------------------------------ helpers */

const todayIso = (): string => {
  const d = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const financialYear = (iso: string): string => {
  const m = /^(\d{4})-(\d{2})/.exec(iso);
  if (!m) return '';
  const start = Number(m[2]) >= 4 ? Number(m[1]) : Number(m[1]) - 1;
  return `${start}-${String(start + 1).slice(2)}`;
};

const ageFrom = (iso?: string | null): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return '';
  const now = new Date();
  let age = now.getFullYear() - Number(m[1]);
  const diff = now.getMonth() + 1 - Number(m[2]);
  if (diff < 0 || (diff === 0 && now.getDate() < Number(m[3]))) age--;
  return age >= 0 && age < 120 ? String(age) : '';
};

const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const below100 = (n: number): string => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const below1000 = (n: number): string => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : '', n % 100 ? below100(n % 100) : ''].filter(Boolean).join(' ');
export const rupeesInWords = (num: number): string => {
  let n = Math.floor(Math.abs(Number(num) || 0));
  if (n === 0) return 'Zero';
  const parts: string[] = [];
  const crore = Math.floor(n / 10000000); n %= 10000000;
  const lakh = Math.floor(n / 100000); n %= 100000;
  const thousand = Math.floor(n / 1000); n %= 1000;
  if (crore) parts.push(`${below100(crore)} Crore`);
  if (lakh) parts.push(`${below100(lakh)} Lakh`);
  if (thousand) parts.push(`${below100(thousand)} Thousand`);
  if (n) parts.push(below1000(n));
  return parts.join(' ');
};

const money = (n: unknown): string => {
  const v = Number(n);
  return Number.isFinite(v) && v > 0 ? `Rs. ${v.toLocaleString('en-IN')}/-` : '';
};

/** Label / short text in the chosen language ("हिन्दी / English" when both). */
const L = (lang: DocLang, x: Tx): string =>
  lang === 'en' ? x.en : lang === 'hi' ? x.hi : `<span class="hi">${x.hi}</span><span class="en">${x.en}</span>`;

/** A paragraph: one language, or Hindi followed by English. */
const P = (lang: DocLang, x: Tx, cls = ''): string => {
  const c = cls ? ` ${cls}` : '';
  if (lang === 'en') return `<p class="en${c}">${x.en}</p>`;
  if (lang === 'hi') return `<p class="hi${c}">${x.hi}</p>`;
  return `<p class="hi${c}">${x.hi}</p><p class="en${c}">${x.en}</p>`;
};

const box = (checked = false): string => `<span class="box">${checked ? '&#10003;' : ''}</span>`;
const choice = (lang: DocLang, opts: Tx[], pick = -1): string =>
  opts.map((o, i) => `<span class="ch">${box(i === pick)} ${L(lang, o)}</span>`).join(' ');

/** One row of label / value pairs. `cols` = number of label+value pairs on the row (1 or 2). */
const cell = (lang: DocLang, label: Tx, value: string, span = 1): string =>
  `<td class="lb">${L(lang, label)}</td><td class="vl"${span > 1 ? ` colspan="${span}"` : ''}>${value || '&nbsp;'}</td>`;

const tag = (s: string) => ({ en: s, hi: s });

/** Numbered clauses: a single column, or Hindi | English side by side. */
const clauseTable = (lang: DocLang, items: { n: string; tx: Tx }[]): string => {
  const rows = items
    .map((it) =>
      lang === 'both'
        ? `<tr><td class="cn">${it.n}</td><td class="hi cl">${it.tx.hi}</td><td class="en cl">${it.tx.en}</td></tr>`
        : `<tr><td class="cn">${it.n}</td><td class="${lang} cl">${lang === 'en' ? it.tx.en : it.tx.hi}</td></tr>`
    )
    .join('');
  return `<table class="cls ${lang === 'both' ? 'two' : 'one'}">${rows}</table>`;
};

const secTitle = (lang: DocLang, n: string, x: Tx): string =>
  `<h3 class="sh">${n}. ${lang === 'en' ? x.en : lang === 'hi' ? x.hi : `${x.hi} <span class="en">/ ${x.en}</span>`}</h3>`;

const CSS = `
  @page { size: A4 portrait; margin: 12mm 12mm 15mm 12mm;
    @bottom-left { content: "Vidhya Security Force & Housekeeping Services"; font: 8px "Segoe UI", Arial, sans-serif; color: #666; }
    @bottom-right { content: "Page " counter(page) " of " counter(pages); font: 8px "Segoe UI", Arial, sans-serif; color: #666; } }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; }
  body { font-family: "Nirmala UI", "Mangal", "Noto Sans Devanagari", "Segoe UI", Arial, sans-serif; font-size: 11px; color: #111; line-height: 1.45; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .doc { page-break-before: always; }
  .doc:first-child { page-break-before: auto; }
  .lh { display: flex; align-items: center; gap: 10px; border-bottom: 2px solid #991b1b; padding-bottom: 6px; }
  .lh img { width: 58px; height: 58px; object-fit: contain; }
  .lh .co { flex: 1; text-align: center; }
  .lh h1 { margin: 0; font-size: 16px; letter-spacing: .3px; text-transform: uppercase; }
  .lh .hi-name { font-size: 14px; font-weight: 700; }
  .lh .lic { margin: 2px 0; font-size: 9px; font-weight: 700; color: #991b1b; }
  .lh .ad { font-size: 8.8px; color: #333; }
  .photo { width: 30mm; height: 37mm; border: 1px solid #111; display: flex; align-items: center; justify-content: center; text-align: center; font-size: 8px; color: #666; overflow: hidden; flex-shrink: 0; }
  .photo img { width: 100%; height: 100%; object-fit: cover; }
  .title { margin: 7px 0 6px; display: flex; justify-content: space-between; align-items: center; background: #991b1b; color: #fff; padding: 5px 9px; border-radius: 3px; }
  .title h2 { margin: 0; font-size: 13.5px; letter-spacing: .6px; }
  .title h2 .en { font-size: 10.5px; font-weight: 500; letter-spacing: .3px; }
  .title .meta { font-size: 9.5px; text-align: right; }
  .sec { margin: 8px 0 3px; font-size: 10px; font-weight: 700; letter-spacing: .5px; text-transform: uppercase; color: #991b1b; page-break-after: avoid; }
  table.f { width: 100%; border-collapse: collapse; table-layout: fixed; page-break-inside: avoid; }
  table.f td { border: 1px solid #555; padding: 4px 6px; vertical-align: top; }
  td.lb { width: 17%; background: #f1f1f1; font-weight: 600; font-size: 9.5px; }
  td.vl { width: 33%; font-size: 11px; font-weight: 600; min-height: 16px; }
  .lb .en, .ch .en { display: block; font-weight: 400; font-size: 8.3px; color: #444; }
  .ch { display: inline-block; margin-right: 12px; font-weight: 500; font-size: 10px; white-space: nowrap; }
  .ch .en { display: inline; margin-left: 3px; }
  .box { display: inline-block; width: 11px; height: 11px; border: 1px solid #111; text-align: center; font-size: 9.5px; font-weight: 800; line-height: 10px; vertical-align: -2px; }
  .fam td { height: 22px; }
  .fam th { background: #f1f1f1; border: 1px solid #555; padding: 3px 5px; font-size: 9.5px; text-align: left; }
  table.fam { width: 100%; border-collapse: collapse; page-break-inside: avoid; }
  table.fam td { border: 1px solid #555; padding: 3px 5px; }
  .docs { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px 8px; border: 1px solid #555; padding: 6px 7px; page-break-inside: avoid; }
  .dk { display: flex; align-items: center; gap: 5px; font-size: 10px; }
  .decl { margin-top: 7px; border: 1px solid #555; padding: 6px 8px; font-size: 10px; line-height: 1.5; page-break-inside: avoid; }
  .decl p { margin: 0 0 3px; }
  .sign { display: flex; justify-content: space-between; gap: 36px; margin-top: 38px; page-break-inside: avoid; }
  .sign .s { flex: 1; text-align: center; }
  .sign .line { border-top: 1px solid #111; padding-top: 3px; font-weight: 700; font-size: 10.5px; }
  .sign .sub { font-size: 9px; color: #444; font-weight: 400; margin-top: 1px; }
  .sign .stamp { height: 15px; font-size: 9.5px; }
  .three { display: flex; justify-content: space-between; gap: 22px; margin-top: 30px; page-break-inside: avoid; }
  .three .s { flex: 1; text-align: center; }
  .thumb { width: 24mm; height: 28mm; border: 1px solid #111; margin: 0 auto 4px; font-size: 8px; color: #666; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 2px; }
  .cut { margin: 18px 0 8px; border-top: 1px dashed #111; text-align: center; height: 0; }
  .cut span { position: relative; top: -7px; background: #fff; padding: 0 8px; font-size: 9px; color: #444; }
  .slip { border: 1.5px dashed #111; padding: 7px 9px; page-break-inside: avoid; }
  .slip-h { font-weight: 800; font-size: 10px; letter-spacing: .3px; margin-bottom: 4px; }
  .slip-t { width: 100%; border-collapse: collapse; }
  .slip-t td { padding: 3px 6px 3px 0; vertical-align: top; }
  .sl { display: block; font-size: 8.3px; color: #555; text-transform: uppercase; }
  .mono { font-family: Consolas, "Courier New", monospace; }
  .pin { font-size: 17px; letter-spacing: 3px; }
  .slip-n { font-size: 8.5px; color: #333; margin-top: 3px; }
  p { margin: 0 0 5px; }
  p.en { }
  p.hi { }
  .doc.both p.hi { margin-bottom: 1px; }
  .doc.both p.en { color: #333; font-size: 10px; }
  .meta-row { display: flex; justify-content: space-between; font-size: 10.5px; margin: 8px 0 4px; }
  .appt { font-size: 10.2px; line-height: 1.38; }
  .appt p { margin: 0 0 3px; }
  .appt table.f td { padding: 2.5px 5px; }
  .appt td.vl { font-size: 10.2px; }
  .appt td.lb { font-size: 9px; }
  .appt .meta-row { margin: 5px 0 2px; }
  .appt .subject { margin: 5px 0; }
  .appt .sec { margin: 5px 0 2px; }
  .appt table.cls.one td.cl { font-size: 9.7px; line-height: 1.36; }
  .appt table.cls td { padding: 1.5px 4px 2px; }
  .appt .sign { margin-top: 20px; }
  .appt .decl { margin-top: 8px; padding: 5px 8px; }
  .appt .box { width: 9px; height: 9px; line-height: 8px; font-size: 8px; }
  .appt .ch { font-size: 9px; margin-right: 8px; }
  .subject { margin: 8px 0; font-weight: 700; text-align: center; text-decoration: underline; font-size: 11.5px; }
  .sh { margin: 9px 0 3px; font-size: 11px; color: #991b1b; text-transform: uppercase; letter-spacing: .3px; page-break-after: avoid; }
  .sh .en { text-transform: none; font-weight: 500; font-size: 10px; color: #444; }
  table.cls { width: 100%; border-collapse: collapse; margin-bottom: 2px; }
  table.cls td { vertical-align: top; padding: 2px 4px 3px; }
  table.cls tr { page-break-inside: avoid; }
  td.cn { width: 7.5mm; font-weight: 700; color: #991b1b; font-size: 10px; white-space: nowrap; }
  table.cls.two td.cl { width: 50%; font-size: 9.6px; line-height: 1.38; }
  table.cls.two td.hi { padding-right: 8px; }
  table.cls.two td.en { border-left: 1px solid #bbb; padding-left: 8px; color: #222; }
  table.cls.one td.cl { font-size: 10.4px; line-height: 1.45; text-align: justify; }
  table.disc { width: 100%; border-collapse: collapse; margin: 3px 0; }
  table.disc th { background: #f1f1f1; border: 1px solid #555; padding: 3px 5px; font-size: 9.3px; text-align: left; }
  table.disc td { border: 1px solid #555; padding: 3px 5px; font-size: 9.6px; vertical-align: top; }
  table.disc tr { page-break-inside: avoid; }
  table.disc td .hi, table.disc td .en { display: block; }
  table.disc td .en { color: #444; font-size: 8.8px; }
  .note { border: 1px solid #ca8a04; background: #fefce8; padding: 4px 7px; font-size: 9.3px; margin: 4px 0; page-break-inside: avoid; }
  table.items { width: 100%; border-collapse: collapse; margin: 6px 0; }
  table.items th { background: #f1f1f1; border: 1px solid #555; padding: 4px 5px; font-size: 9.5px; text-align: left; }
  table.items td { border: 1px solid #555; padding: 5px; height: 23px; font-size: 10.5px; }
`;

function letterhead(lang: DocLang, c: PrintCompany, logoSrc: string, rightHtml = ''): string {
  const nameHi = `<div class="hi-name">${POLICY.COMPANY_NAME_HI}</div>`;
  return `<div class="lh">
    <img src="${esc(logoSrc)}" alt="">
    <div class="co">
      ${lang === 'hi' ? nameHi : `<h1>${esc(c.name)}</h1>${lang === 'both' ? nameHi : ''}`}
      ${c.psara ? `<div class="lic">PSARA Madhya Pradesh Licensed &bull; ${lang === 'hi' ? 'लाइसेंस क्र.' : 'Licence No.'} ${esc(c.psara)}</div>` : ''}
      <div class="ad">${esc(c.address)}${c.phone ? ` &nbsp;|&nbsp; ${lang === 'hi' ? 'फोन' : 'Ph'}: ${esc(c.phone)}` : ''}${c.email ? ` &nbsp;|&nbsp; ${esc(c.email)}` : ''}</div>
    </div>
    ${rightHtml}
  </div>`;
}

interface Ctx {
  lang: DocLang;
  c: PrintCompany;
  g: GuardProfile;
  logoSrc: string;
  photoSrc: string;
  issue: string; // yyyy-mm-dd
  issueFmt: string;
  designation: string;
  refSuffix: string;
  signatory: string;
  senior: boolean;
}

const title = (cx: Ctx, tx: Tx, metaHtml: string): string =>
  `<div class="title"><h2>${cx.lang === 'en' ? tx.en : cx.lang === 'hi' ? tx.hi : `${tx.hi} <span class="en">/ ${tx.en}</span>`}</h2><div class="meta">${metaHtml}</div></div>`;

const signBlock = (cx: Ctx, left: Tx, right: Tx, withStamp = true): string => `
  <div class="sign">
    <div class="s"><div class="stamp"></div><div class="line">${L(cx.lang, left)}<div class="sub">${L(cx.lang, { en: `Name: ${esc(cx.g.full_name)} &nbsp; Date: ____ / ____ / ________`, hi: `नाम: ${esc(cx.g.full_name)} &nbsp; दिनांक: ____ / ____ / ________` })}</div></div></div>
    <div class="s"><div class="stamp">${withStamp ? `${cx.lang === 'hi' ? 'के लिए' : 'For'} ${esc(cx.lang === 'hi' ? POLICY.COMPANY_NAME_HI : cx.c.name)}` : ''}</div><div class="line">${L(cx.lang, right)}<div class="sub">${esc(cx.signatory)} &nbsp;${cx.lang === 'hi' ? '(कार्यालय की मुहर)' : '(Office seal)'}</div></div></div>
  </div>`;

/* ------------------------------------------------------------------ 1. registration form */

function registrationDoc(cx: Ctx, o: EmployeePackOptions): string {
  const { lang, g, c } = cx;
  const hasBank = !!(g.account_no || g.ifsc_code || g.bank_name);
  const age = ageFrom(g.date_of_birth);
  const dob = g.date_of_birth ? `${fmtDate(g.date_of_birth)}${age ? ` (${age} ${lang === 'hi' ? 'वर्ष' : 'yrs'})` : ''}` : '';
  const yn = [{ en: 'No', hi: 'नहीं' }, { en: 'Yes', hi: 'हाँ' }];
  const photo = `<div class="photo">${cx.photoSrc ? `<img src="${esc(cx.photoSrc)}" alt="">` : L(lang === 'both' ? 'en' : lang, { en: 'Affix passport<br>size photo', hi: 'पासपोर्ट साइज़<br>फोटो चिपकाएँ' })}</div>`;

  const famRows = [1, 2, 3, 4].map((n) => `<tr><td style="width:6%">${n}</td><td></td><td style="width:20%"></td><td style="width:10%"></td><td style="width:20%"></td></tr>`).join('');

  const docs = o.docItems.length
    ? o.docItems.map((d) => `<div class="dk">${box(d.received)}${esc(d.label)}</div>`).join('')
    : `<div class="dk">${L(lang === 'both' ? 'en' : lang, { en: 'No documents listed', hi: 'कोई दस्तावेज़ सूचीबद्ध नहीं' })}</div>`;

  const decl: Tx = {
    en: `I, <b>${esc(g.full_name)}</b>, solemnly declare that the information given in this form is true and correct to the best of my knowledge. I understand that if any information is found to be false or concealed, my services may be terminated in accordance with the Company rules and the law. I will inform the office of any change in the above details within ${POLICY.CHANGE_REPORT_DAYS} days.`,
    hi: `मैं, <b>${esc(g.full_name)}</b>, शपथपूर्वक घोषणा करता/करती हूँ कि इस फॉर्म में दी गई समस्त जानकारी मेरी जानकारी में सत्य एवं सही है। मैं समझता/समझती हूँ कि यदि कोई जानकारी असत्य पाई गई या छिपाई गई, तो कंपनी के नियमों एवं कानून के अनुसार मेरी सेवा समाप्त की जा सकती है। उपरोक्त विवरण में कोई भी परिवर्तन होने पर मैं ${POLICY.CHANGE_REPORT_DAYS} दिन के भीतर कार्यालय को सूचित करूँगा/करूँगी।`
  };
  const consent: Tx = {
    en: 'I consent to the Company keeping and using my personal data and documents for employment, statutory compliance and client verification.',
    hi: 'मैं अपने व्यक्तिगत डेटा एवं दस्तावेज़ों को नियोजन, वैधानिक अनुपालन तथा क्लाइंट सत्यापन हेतु कंपनी द्वारा रखे व उपयोग किए जाने की सहमति देता/देती हूँ।'
  };
  const nofee: Tx = {
    en: 'The Company charges no fee or deposit for recruitment. Do not pay money to anyone for a job. All dealings regarding documents, wages and advances are to be done only at the office. Disputes are subject to the jurisdiction of ' + POLICY.JURISDICTION_EN + '.',
    hi: 'कंपनी भर्ती के लिए कोई शुल्क या जमा राशि नहीं लेती। नौकरी के लिए किसी को भी पैसे न दें। दस्तावेज़, वेतन एवं अग्रिम से जुड़ा समस्त कार्य केवल कार्यालय में ही होगा। विवाद की स्थिति में न्यायालय क्षेत्र ' + POLICY.JURISDICTION_HI + ' रहेगा।'
  };

  const slip = o.credentials
    ? `<div class="cut"><span>&#9986; cut here / यहाँ से काटें</span></div>
  <div class="slip">
    <div class="slip-h">LOGIN DETAILS &mdash; hand this slip to the employee &nbsp;|&nbsp; कर्मचारी को यह पर्ची दें</div>
    <table class="slip-t"><tr>
      <td><span class="sl">Employee</span><b>${esc(g.full_name)}</b></td>
      <td><span class="sl">Login ID</span><b class="mono">${esc(o.credentials.login_id)}</b></td>
      <td><span class="sl">Mobile (also works)</span><b class="mono">${esc(o.credentials.mobile)}</b></td>
      <td><span class="sl">8-digit PIN</span><b class="mono pin">${esc(o.credentials.pin)}</b></td>
    </tr></table>
    <div class="slip-n">Keep the PIN private and do not share it with anyone. If it is lost, ask the office to reset it. &nbsp;|&nbsp; PIN किसी को न बताएं; खो जाए तो ऑफ़िस से रीसेट करवाएं।</div>
  </div>`
    : '';

  return `<section class="doc ${lang}">
  ${letterhead(lang, c, cx.logoSrc, photo)}
  ${title(cx, { en: 'EMPLOYEE REGISTRATION FORM', hi: 'कर्मचारी पंजीकरण फॉर्म (निजी जानकारी)' }, `${L(lang === 'both' ? 'en' : lang, { en: 'Form No', hi: 'फॉर्म क्र.' })}: <b>${esc(g.id)}</b><br>${L(lang === 'both' ? 'en' : lang, { en: 'Date', hi: 'दिनांक' })}: <b>${esc(cx.issueFmt)}</b>`)}

  <div class="sec">${L(lang, { en: 'A. Personal details', hi: 'क. व्यक्तिगत विवरण' })}</div>
  <table class="f">
    <tr>${cell(lang, { en: 'Employee UID', hi: 'कर्मचारी UID' }, esc(g.id))}${cell(lang, { en: 'Designation', hi: 'पद' }, esc(cx.designation))}</tr>
    <tr>${cell(lang, { en: 'Full name', hi: 'कर्मचारी का नाम' }, esc(g.full_name))}${cell(lang, { en: "Father's name", hi: 'पिता का नाम' }, esc(g.father_name))}</tr>
    <tr>${cell(lang, { en: "Husband's / Wife's name", hi: 'पति / पत्नी का नाम' }, '')}${cell(lang, { en: 'Gender', hi: 'लिंग' }, choice(lang === 'both' ? 'hi' : lang, [{ en: 'Male', hi: 'पुरुष' }, { en: 'Female', hi: 'महिला' }, { en: 'Other', hi: 'अन्य' }]))}</tr>
    <tr>${cell(lang, { en: 'Date of birth', hi: 'जन्म तारीख' }, esc(dob))}${cell(lang, { en: 'Marital status', hi: 'वैवाहिक स्थिति' }, choice(lang === 'both' ? 'hi' : lang, [{ en: 'Unmarried', hi: 'अविवाहित' }, { en: 'Married', hi: 'विवाहित' }, { en: 'Widow/er', hi: 'विधवा/विधुर' }]))}</tr>
    <tr>${cell(lang, { en: 'Nationality', hi: 'राष्ट्रीयता' }, '')}${cell(lang, { en: 'Height (cm)', hi: 'ऊँचाई (सेमी)' }, '')}</tr>
    <tr>${cell(lang, { en: 'Educational qualification', hi: 'शैक्षणिक पात्रता' }, '')}${cell(lang, { en: 'Blood group', hi: 'रक्त समूह' }, '')}</tr>
    <tr>${cell(lang, { en: 'Identification mark', hi: 'पहचान चिह्न' }, '', 3)}</tr>
    <tr>${cell(lang, { en: 'Mobile', hi: 'मोबाइल' }, esc(g.mobile))}${cell(lang, { en: 'Emergency contact', hi: 'आपातकालीन संपर्क' }, esc(g.alternate_phone))}</tr>
  </table>

  <div class="sec">${L(lang, { en: 'B. Address', hi: 'ख. पता' })}</div>
  <table class="f">
    <tr>${cell(lang, { en: 'Permanent address', hi: 'स्थायी पता' }, esc(g.address), 3)}</tr>
    <tr>${cell(lang, { en: 'Village / Town', hi: 'गाँव / शहर' }, '')}${cell(lang, { en: 'Post office', hi: 'पोस्ट ऑफिस' }, '')}</tr>
    <tr>${cell(lang, { en: 'Tehsil', hi: 'तहसील' }, '')}${cell(lang, { en: 'Police station', hi: 'थाना' }, '')}</tr>
    <tr>${cell(lang, { en: 'District', hi: 'जिला' }, esc(g.district))}${cell(lang, { en: 'State', hi: 'राज्य' }, esc(g.state))}</tr>
    <tr>${cell(lang, { en: 'PIN code', hi: 'पिन कोड' }, esc(g.pin_code))}${cell(lang, { en: 'Phone / other contact', hi: 'फोन / अन्य संपर्क' }, '')}</tr>
    <tr>${cell(lang, { en: 'Present / local address', hi: 'स्थानीय पता' }, '', 3)}</tr>
  </table>

  <div class="sec">${L(lang, { en: 'C. Employment details', hi: 'ग. नियुक्ति विवरण' })}</div>
  <table class="f">
    <tr>${cell(lang, { en: 'Date of joining', hi: 'नौकरी में दाखिल तारीख' }, esc(fmtDate(g.date_of_joining)))}${cell(lang, { en: 'Posting / client unit', hi: 'तैनाती / क्लाइंट यूनिट' }, esc(g.assigned_unit || (lang === 'hi' ? 'तैनाती शेष' : 'To be posted')))}</tr>
    <tr>${cell(lang, { en: 'Monthly wage (gross)', hi: 'मासिक वेतन (कुल)' }, esc(money(g.monthly_salary)))}${cell(lang, { en: 'Skill category', hi: 'कौशल श्रेणी' }, choice(lang === 'both' ? 'hi' : lang, [{ en: 'Unskilled', hi: 'अकुशल' }, { en: 'Semi-skilled', hi: 'अर्ध-कुशल' }, { en: 'Skilled', hi: 'कुशल' }]))}</tr>
    <tr>${cell(lang, { en: 'UAN (EPF)', hi: 'UAN (पीएफ)' }, '')}${cell(lang, { en: 'ESIC IP number', hi: 'ESIC आईपी नंबर' }, '')}</tr>
    <tr>${cell(lang, { en: 'Previous employer &amp; experience', hi: 'पूर्व नियोक्ता व अनुभव' }, '', 3)}</tr>
    <tr>${cell(lang, { en: 'App login ID', hi: 'ऐप लॉगिन ID' }, esc(o.loginId || ''), 3)}</tr>
  </table>

  <div class="sec">${L(lang, { en: 'D. Bank &amp; KYC details', hi: 'घ. बैंक एवं केवाईसी विवरण' })}</div>
  <table class="f">
    ${
      hasBank
        ? `<tr>${cell(lang, { en: 'Bank', hi: 'बैंक' }, esc(g.bank_name))}${cell(lang, { en: 'Branch', hi: 'शाखा' }, esc([g.bank_branch, g.bank_city].filter(Boolean).join(', ')))}</tr>
    <tr>${cell(lang, { en: 'Account number', hi: 'खाता संख्या' }, esc(g.account_no))}${cell(lang, { en: 'IFSC code', hi: 'IFSC कोड' }, esc(g.ifsc_code))}</tr>`
        : `<tr>${cell(lang, { en: 'Bank account', hi: 'बैंक खाता' }, L(lang === 'both' ? 'en' : lang, { en: 'Not provided', hi: 'उपलब्ध नहीं' }), 3)}</tr>`
    }
    <tr>${cell(lang, { en: 'PAN', hi: 'पैन' }, esc(g.pan_number))}${cell(lang, { en: 'Aadhaar (last 4 digits only)', hi: 'आधार (केवल अंतिम 4 अंक)' }, 'XXXX XXXX ____')}</tr>
  </table>

  <div class="sec">${L(lang, { en: 'E. Family details &amp; nominee', hi: 'ङ. परिवार का विवरण तथा नामांकन' })}</div>
  <table class="fam">
    <tr><th>#</th><th>${L(lang, { en: 'Name', hi: 'नाम' })}</th><th>${L(lang, { en: 'Relation', hi: 'रिश्ता' })}</th><th>${L(lang, { en: 'Age', hi: 'आयु' })}</th><th>${L(lang, { en: 'Share of benefit (%)', hi: 'देय राशि का हिस्सा (%)' })}</th></tr>
    ${famRows}
  </table>

  <div class="sec">${L(lang, { en: 'F. Background', hi: 'च. पृष्ठभूमि' })}</div>
  <table class="f">
    <tr>${cell(lang, { en: 'Ever punished by a court for any offence?', hi: 'क्या कभी किसी कारण सजा हुई थी?' }, choice(lang === 'both' ? 'hi' : lang, yn) + '<br>' + L(lang === 'both' ? 'en' : lang, { en: 'If yes, details &amp; period:', hi: 'यदि हाँ, कारण व सजा की अवधि:' }), 3)}</tr>
    <tr>${cell(lang, { en: 'Any criminal case pending?', hi: 'क्या कोई आपराधिक प्रकरण लंबित है?' }, choice(lang === 'both' ? 'hi' : lang, yn), 3)}</tr>
    <tr>${cell(lang, { en: 'Ever dismissed from a job?', hi: 'क्या कभी नौकरी से निकाला गया?' }, choice(lang === 'both' ? 'hi' : lang, yn), 3)}</tr>
  </table>

  <div class="sec">${L(lang, { en: 'G. Documents received', hi: 'छ. प्राप्त दस्तावेज़' })}</div>
  <div class="docs">${docs}</div>

  <div class="decl">
    <b>${L(lang === 'both' ? 'en' : lang, { en: 'Declaration', hi: 'घोषणा' })}:</b>
    ${P(lang, decl)}
    ${P(lang, consent)}
    ${P(lang, nofee, 'small')}
  </div>

  <div class="sign">
    <div class="s"><div class="stamp"></div><div class="line">${L(lang, { en: 'Employee Signature / Thumb Impression', hi: 'कर्मचारी के हस्ताक्षर / अंगूठा निशान' })}<div class="sub">${L(lang, { en: `Name: ${esc(g.full_name)} &nbsp; Date: ____ / ____ / ________`, hi: `नाम: ${esc(g.full_name)} &nbsp; दिनांक: ____ / ____ / ________` })}</div></div></div>
    <div class="s"><div class="stamp">${lang === 'hi' ? 'के लिए' : 'For'} ${esc(lang === 'hi' ? POLICY.COMPANY_NAME_HI : c.name)}</div><div class="line">${L(lang, { en: 'Recruiting Officer / Authorised Signatory', hi: 'भर्ती अधिकारी / अधिकृत हस्ताक्षरकर्ता' })}<div class="sub">${esc(cx.signatory)} &nbsp;${lang === 'hi' ? '(कार्यालय की मुहर)' : '(Office seal)'}</div></div></div>
  </div>
  ${slip}
</section>`;
}

/* ------------------------------------------------------------------ 2. appointment letter */

function appointmentDoc(cx: Ctx): string {
  const { lang, g, c } = cx;
  const refNo = `VSF/APT/${financialYear(cx.issue)}/${esc(g.id)}`;
  const wage = money(g.monthly_salary);
  const words = Number(g.monthly_salary) > 0 && lang !== 'hi' ? ` (Rupees ${rupeesInWords(Number(g.monthly_salary))} Only)` : '';
  const dojFmt = fmtDate(g.date_of_joining) || '____ / ____ / ________';
  const posting = g.assigned_unit || (lang === 'hi' ? 'कंपनी द्वारा निर्धारित क्लाइंट स्थल' : 'Client site assigned by the Company');
  const noticeDays = cx.senior ? POLICY.NOTICE_DAYS_SENIOR : POLICY.NOTICE_DAYS;
  const skill = choice(lang === 'both' ? 'hi' : lang, [{ en: 'Unskilled', hi: 'अकुशल' }, { en: 'Semi-skilled', hi: 'अर्ध-कुशल' }, { en: 'Skilled', hi: 'कुशल' }, { en: 'Highly skilled', hi: 'उच्च कुशल' }]);
  const shift = choice(lang === 'both' ? 'hi' : lang, [{ en: '8 hours', hi: '8 घंटे' }, { en: '12 hours', hi: '12 घंटे' }]);

  const intro: Tx = {
    en: `With reference to your application and the selection process, we are pleased to appoint you as <b>${esc(cx.designation)}</b> with effect from <b>${esc(dojFmt)}</b>, on the particulars and terms given below.`,
    hi: `आपके आवेदन एवं चयन प्रक्रिया के संदर्भ में, आपको <b>${esc(cx.designation)}</b> के पद पर दिनांक <b>${esc(dojFmt)}</b> से नीचे दिए गए विवरण एवं शर्तों पर नियुक्त किया जाता है।`
  };

  const terms = [
    {
      n: '1',
      tx: {
        en: 'This appointment is subject to satisfactory police verification, completion of the training required under the Private Security Agencies (Regulation) Act, 2005 (PSARA), medical fitness, and the documents and information you have given being true.',
        hi: 'यह नियुक्ति संतोषजनक पुलिस सत्यापन, निजी सुरक्षा एजेंसी (विनियमन) अधिनियम, 2005 (PSARA) के अंतर्गत आवश्यक प्रशिक्षण की पूर्ति, चिकित्सकीय रूप से स्वस्थ होने तथा आपके द्वारा दिए गए दस्तावेज़ों व जानकारी के सत्य होने पर निर्भर है।'
      }
    },
    {
      n: '2',
      tx: {
        en: 'Your appointment is linked to the Company\'s service contracts with its clients. You may be posted or transferred to any client site, in Indore, elsewhere in Madhya Pradesh or in India, according to operational needs and with reasonable notice.',
        hi: 'आपकी नियुक्ति कंपनी के क्लाइंट सेवा अनुबंधों से जुड़ी है। संचालन की आवश्यकता के अनुसार, उचित सूचना देकर आपको इंदौर, मध्य प्रदेश या भारत में किसी भी क्लाइंट स्थल पर तैनात या स्थानांतरित किया जा सकता है।'
      }
    },
    {
      n: '3',
      tx: {
        en: `The first ${POLICY.PROBATION_MONTHS} months are a probation period, which the Company may extend once, up to ${POLICY.PROBATION_MAX_MONTHS} months in all, by written notice. During probation, either side may end the service with ${POLICY.PROBATION_NOTICE_DAYS} days' written notice. After confirmation, either side must give ${noticeDays} days' written notice (or pay in lieu), subject to applicable law.`,
        hi: `प्रथम ${POLICY.PROBATION_MONTHS} माह परिवीक्षा अवधि हैं, जिसे कंपनी लिखित सूचना देकर एक बार, कुल अधिकतम ${POLICY.PROBATION_MAX_MONTHS} माह तक बढ़ा सकती है। परिवीक्षा के दौरान कोई भी पक्ष ${POLICY.PROBATION_NOTICE_DAYS} दिन की लिखित सूचना देकर सेवा समाप्त कर सकता है। पुष्टि के बाद दोनों पक्षों को ${noticeDays} दिन की लिखित सूचना (या उसके बदले वेतन) देनी होगी, जो लागू कानून के अधीन है।`
      }
    },
    {
      n: '4',
      tx: {
        en: `Wages are calculated on the duties actually worked and paid every month into your bank account on or before the ${POLICY.WAGE_DAY}th of the following month, as required by the Code on Wages, 2019. A wage slip is given every month. Statutory deductions (EPF, ESIC and others, as applicable) are made as per law; no other deduction is made except as allowed by law (see the Terms of Service).`,
        hi: `वेतन वास्तव में की गई ड्यूटी के आधार पर गिना जाएगा और वेतन संहिता, 2019 के अनुसार प्रत्येक माह आपके बैंक खाते में अगले माह की ${POLICY.WAGE_DAY} तारीख तक या उससे पहले भुगतान किया जाएगा। प्रत्येक माह वेतन पर्ची दी जाएगी। वैधानिक कटौतियाँ (ईपीएफ, ईएसआईसी आदि, जहाँ लागू हों) कानून के अनुसार होंगी; कानून द्वारा अनुमत के अलावा कोई कटौती नहीं होगी (सेवा शर्तें देखें)।`
      }
    },
    {
      n: '5',
      tx: {
        en: 'Leave, weekly off, bonus, gratuity, EPF, ESIC and other benefits will be given as provided by law and the Company policy, as applicable to you.',
        hi: 'अवकाश, साप्ताहिक अवकाश, बोनस, ग्रेच्युटी, ईपीएफ, ईएसआईसी तथा अन्य लाभ कानून एवं कंपनी नीति के अनुसार, जैसा आप पर लागू हो, दिए जाएँगे।'
      }
    },
    {
      n: '6',
      tx: {
        en: 'The Company\'s Terms of Service &amp; Duty Rules, a copy of which is given to you, form part of this letter. You must follow the lawful instructions of the Company, its supervisors and the client\'s authorised officers.',
        hi: 'कंपनी की सेवा शर्तें एवं ड्यूटी नियम, जिनकी प्रति आपको दी गई है, इस पत्र का अंग हैं। आपको कंपनी, उसके सुपरवाइज़रों तथा क्लाइंट के अधिकृत अधिकारियों के वैध निर्देशों का पालन करना होगा।'
      }
    },
    {
      n: '7',
      tx: {
        en: 'The Company does not charge any fee, deposit or commission for this appointment. Please do not pay money to anyone. Report any such demand to the Director at once.',
        hi: 'कंपनी इस नियुक्ति के लिए कोई शुल्क, जमा राशि या कमीशन नहीं लेती। कृपया किसी को भी पैसे न दें। ऐसी कोई माँग होने पर तुरंत निदेशक को सूचित करें।'
      }
    }
  ];

  const ack: Tx = {
    en: `I have read this letter (or had it read out and explained to me in Hindi), understood it, and accept the appointment on the above terms.`,
    hi: `मैंने यह पत्र पढ़ लिया है (अथवा मुझे हिंदी में पढ़कर समझाया गया है), मैं इसे समझ गया/गई हूँ और उपरोक्त शर्तों पर इस नियुक्ति को स्वीकार करता/करती हूँ।`
  };

  return `<section class="doc ${lang} appt">
  ${letterhead(lang, c, cx.logoSrc)}
  <div class="meta-row"><span>${L(lang === 'both' ? 'en' : lang, { en: 'Ref. No.', hi: 'संदर्भ क्र.' })}: <b>${refNo}</b></span><span>${L(lang === 'both' ? 'en' : lang, { en: 'Date', hi: 'दिनांक' })}: <b>${esc(cx.issueFmt)}</b></span></div>
  <p>${L(lang === 'both' ? 'en' : lang, { en: 'To,', hi: 'प्रति,' })}<br><b>${esc(g.full_name)}</b>${g.father_name ? `, ${L(lang === 'both' ? 'en' : lang, { en: 'S/o', hi: 'पुत्र/पुत्री' })} ${esc(g.father_name)}` : ''}<br>${esc([g.address, g.district, g.state, g.pin_code].filter(Boolean).join(', '))}</p>
  <div class="subject">${L(lang, { en: `LETTER OF APPOINTMENT &mdash; ${esc(cx.designation)}`, hi: `नियुक्ति पत्र &mdash; ${esc(cx.designation)}` })}</div>
  ${P(lang, { en: 'Dear ' + esc(g.full_name) + ',', hi: 'प्रिय ' + esc(g.full_name) + ',' })}
  ${P(lang, intro)}

  <table class="f">
    <tr>${cell(lang, { en: 'Name', hi: 'नाम' }, esc(g.full_name))}${cell(lang, { en: "Father's name", hi: 'पिता का नाम' }, esc(g.father_name))}</tr>
    <tr>${cell(lang, { en: 'Date of birth', hi: 'जन्म तारीख' }, esc(fmtDate(g.date_of_birth)))}${cell(lang, { en: 'Aadhaar no. (only with your consent)', hi: 'आधार संख्या (केवल आपकी सहमति से)' }, '')}</tr>
    <tr>${cell(lang, { en: 'Designation', hi: 'पद' }, esc(cx.designation))}${cell(lang, { en: 'Skill category', hi: 'कौशल श्रेणी' }, skill)}</tr>
    <tr>${cell(lang, { en: 'Type of employment', hi: 'नियोजन का प्रकार' }, L(lang === 'both' ? 'en' : lang, { en: 'Contractual, linked to client service contract', hi: 'अनुबंधात्मक, क्लाइंट सेवा अनुबंध से संबद्ध' }))}${cell(lang, { en: 'Date of joining', hi: 'कार्यग्रहण तिथि' }, esc(dojFmt))}</tr>
    <tr>${cell(lang, { en: 'Place of posting', hi: 'तैनाती स्थल' }, esc(posting))}${cell(lang, { en: 'Probation', hi: 'परिवीक्षा अवधि' }, L(lang === 'both' ? 'en' : lang, { en: `${POLICY.PROBATION_MONTHS} months`, hi: `${POLICY.PROBATION_MONTHS} माह` }))}</tr>
    <tr>${cell(lang, { en: 'Shift / hours of work', hi: 'शिफ्ट / कार्य के घंटे' }, shift + '<br>' + L(lang === 'both' ? 'en' : lang, { en: 'As per client roster; up to 8 hrs a day / 48 hrs a week, beyond which overtime applies', hi: 'क्लाइंट रोस्टर अनुसार; दैनिक 8 घंटे / साप्ताहिक 48 घंटे तक, इससे अधिक पर ओवरटाइम लागू' }))}${cell(lang, { en: 'Weekly off', hi: 'साप्ताहिक अवकाश' }, L(lang === 'both' ? 'en' : lang, { en: 'As per roster and law', hi: 'रोस्टर एवं कानून अनुसार' }))}</tr>
    <tr>${cell(lang, { en: 'Wage (gross, per month)', hi: 'वेतन (कुल, प्रति माह)' }, esc(wage + words) + (wage ? '<br>' : '') + L(lang === 'both' ? 'en' : lang, { en: 'Not less than the applicable minimum wage', hi: 'लागू न्यूनतम मजदूरी से कम नहीं' }))}${cell(lang, { en: 'Wage period / payment', hi: 'वेतन अवधि / भुगतान' }, L(lang === 'both' ? 'en' : lang, { en: `Monthly; bank transfer by the ${POLICY.WAGE_DAY}th of next month`, hi: `मासिक; अगले माह की ${POLICY.WAGE_DAY} तारीख तक बैंक खाते में` }))}</tr>
    <tr>${cell(lang, { en: 'Social security', hi: 'सामाजिक सुरक्षा' }, L(lang === 'both' ? 'en' : lang, { en: 'EPF / ESIC as applicable', hi: 'ईपीएफ / ईएसआईसी, जहाँ लागू' }))}${cell(lang, { en: 'Notice period', hi: 'सूचना अवधि' }, L(lang === 'both' ? 'en' : lang, { en: `${noticeDays} days after confirmation`, hi: `पुष्टि के बाद ${noticeDays} दिन` }))}</tr>
    <tr>${cell(lang, { en: 'Retirement age', hi: 'सेवानिवृत्ति आयु' }, L(lang === 'both' ? 'en' : lang, { en: `${POLICY.RETIREMENT_AGE} years`, hi: `${POLICY.RETIREMENT_AGE} वर्ष` }))}${cell(lang, { en: 'Employee UID', hi: 'कर्मचारी UID' }, esc(g.id))}</tr>
  </table>

  <div class="sec">${L(lang, { en: 'Terms', hi: 'शर्तें' })}</div>
  ${clauseTable(lang, terms)}
  ${P(lang, { en: 'We welcome you to Vidhya Security Force &amp; Housekeeping Services and wish you a successful career with us.', hi: 'हम विद्या सिक्योरिटी फोर्स एंड हाउसकीपिंग सर्विसेज में आपका स्वागत करते हैं और आपके सफल कार्यकाल की शुभकामनाएँ देते हैं।' })}

  <div class="decl" style="margin-top:8px">
    <b>${L(lang === 'both' ? 'en' : lang, { en: 'Acknowledgement &amp; acceptance', hi: 'पावती एवं स्वीकृति' })}:</b>
    ${P(lang, ack)}
  </div>
  <div class="sign" style="margin-top:22px">
    <div class="s"><div class="stamp">${lang === 'hi' ? 'के लिए' : 'For'} ${esc(lang === 'hi' ? POLICY.COMPANY_NAME_HI : c.name)}</div><div class="line">${L(lang, { en: 'Authorised Signatory', hi: 'अधिकृत हस्ताक्षरकर्ता' })}<div class="sub">${esc(cx.signatory)} &nbsp;${lang === 'hi' ? '(कार्यालय की मुहर)' : '(Office seal)'}</div></div></div>
    <div class="s"><div class="stamp"></div><div class="line">${L(lang, { en: 'Employee Signature / Thumb Impression', hi: 'कर्मचारी के हस्ताक्षर / अंगूठा निशान' })}<div class="sub">${L(lang, { en: `Name: ${esc(g.full_name)} &nbsp; Date: ____ / ____ / ________`, hi: `नाम: ${esc(g.full_name)} &nbsp; दिनांक: ____ / ____ / ________` })}</div></div></div>
  </div>
</section>`;
}

/* ------------------------------------------------------------------ 3. terms of service &amp; duty rules */

interface Clause { n: string; tx: Tx }
interface Section { n: string; title: Tx; items: Clause[] }

function termsSections(cx: Ctx): Section[] {
  const g = cx.g;
  const noticeDays = cx.senior ? POLICY.NOTICE_DAYS_SENIOR : POLICY.NOTICE_DAYS;
  const role = g.role;
  const armed = role === 'GUNMAN';
  const supervisor = role === 'SUPERVISOR' || role === 'HOUSEKEEPING_SUPERVISOR';
  const housekeeping = role === 'HOUSEKEEPING' || role === 'HOUSEKEEPING_SUPERVISOR';
  const bouncer = role === 'BOUNCER';
  const pso = role === 'PSO';
  const em = POLICY.EMERGENCY;
  const phone = esc(cx.c.phone || DEFAULT_COMPANY.phone);

  const sections: Section[] = [];
  const add = (title: Tx, items: Tx[]) => {
    const n = String(sections.length + 1);
    sections.push({ n, title, items: items.map((tx, i) => ({ n: `${n}.${i + 1}`, tx })) });
  };

  add({ en: 'Nature of appointment &amp; deployment', hi: 'नियुक्ति की प्रकृति एवं तैनाती' }, [
    {
      en: 'The employee is appointed by Vidhya Security Force &amp; Housekeeping Services (&ldquo;the Company&rdquo;) and is deployed at client sites under service contracts awarded to the Company. The appointment is linked to those contracts. If a client contract ends or a client withdraws the deployment, the Company will try to redeploy the employee; if no suitable deployment is available, the service ends after due notice (or pay in lieu) and payment of all dues as per law.',
      hi: 'कर्मचारी की नियुक्ति विद्या सिक्योरिटी फोर्स एंड हाउसकीपिंग सर्विसेज (&ldquo;कंपनी&rdquo;) द्वारा की जाती है और उसे कंपनी को मिले सेवा अनुबंधों के अंतर्गत क्लाइंट स्थलों पर तैनात किया जाता है। यह नियुक्ति उन अनुबंधों से जुड़ी है। यदि कोई क्लाइंट अनुबंध समाप्त हो जाए या क्लाइंट तैनाती हटा ले, तो कंपनी कर्मचारी को अन्यत्र तैनात करने का प्रयास करेगी; उपयुक्त तैनाती न मिलने पर विधिवत सूचना (या उसके बदले वेतन) तथा समस्त देय राशि के भुगतान के साथ सेवा समाप्त होगी।'
    },
    {
      en: 'The Company may deploy or transfer the employee to any client site in Indore, elsewhere in Madhya Pradesh or in India, according to operational needs, with reasonable notice. Shift, duty hours and weekly off follow the client roster, subject to law.',
      hi: 'संचालन की आवश्यकता के अनुसार, उचित सूचना देकर कंपनी कर्मचारी को इंदौर, मध्य प्रदेश या भारत में किसी भी क्लाइंट स्थल पर तैनात या स्थानांतरित कर सकती है। शिफ्ट, ड्यूटी के घंटे एवं साप्ताहिक अवकाश कानून के अधीन क्लाइंट रोस्टर के अनुसार होंगे।'
    },
    {
      en: 'The employee\'s employer is the Company. The employee shall not ask a client or its staff for direct employment, advances or favours.',
      hi: 'कर्मचारी का नियोक्ता कंपनी है। कर्मचारी क्लाइंट या उसके स्टाफ से सीधी नौकरी, अग्रिम राशि या किसी प्रकार का लाभ नहीं माँगेगा/माँगेगी।'
    },
    {
      en: `Service ends on completing ${POLICY.RETIREMENT_AGE} years of age unless the Company extends it in writing, within the age limits of the PSARA.`,
      hi: `सेवा ${POLICY.RETIREMENT_AGE} वर्ष की आयु पूर्ण होने पर समाप्त होगी, जब तक कंपनी उसे लिखित रूप में न बढ़ाए; यह PSARA की आयु सीमा के भीतर रहेगा।`
    }
  ]);

  add({ en: 'PSARA compliance, verification &amp; fitness', hi: 'PSARA अनुपालन, सत्यापन एवं स्वास्थ्य' }, [
    {
      en: 'Continued employment is subject to satisfactory police verification, the training required under the Private Security Agencies (Regulation) Act, 2005 (PSARA) and its rules, and medical fitness. If any document is found false, or a criminal record or adverse police report is found concealed, the service may be terminated after the employee has been given an opportunity to explain.',
      hi: 'निरंतर नियोजन संतोषजनक पुलिस सत्यापन, निजी सुरक्षा एजेंसी (विनियमन) अधिनियम, 2005 (PSARA) व नियमों के अंतर्गत आवश्यक प्रशिक्षण, तथा चिकित्सकीय स्वास्थ्य पर निर्भर है। यदि कोई दस्तावेज़ फर्जी पाया जाए, या आपराधिक रिकॉर्ड अथवा प्रतिकूल पुलिस रिपोर्ट छिपाई गई हो, तो कर्मचारी को स्पष्टीकरण का अवसर देने के बाद सेवा समाप्त की जा सकती है।'
    },
    {
      en: `The employee must give true documents and inform the office in writing within ${POLICY.CHANGE_REPORT_DAYS} days of any change of address, mobile number, bank account or family details. Letters and messages sent to the last address or mobile number given are treated as delivered.`,
      hi: `कर्मचारी को सही दस्तावेज़ देने होंगे तथा पता, मोबाइल नंबर, बैंक खाते या पारिवारिक विवरण में कोई परिवर्तन होने पर ${POLICY.CHANGE_REPORT_DAYS} दिन के भीतर कार्यालय को लिखित सूचना देनी होगी। अंतिम दिए गए पते या मोबाइल नंबर पर भेजे गए पत्र एवं संदेश प्राप्त माने जाएँगे।`
    },
    {
      en: 'If a doctor\'s report finds the employee medically unfit for duty, the Company may relieve the employee from duty after paying all dues as per law.',
      hi: 'यदि चिकित्सक की रिपोर्ट में कर्मचारी ड्यूटी के लिए चिकित्सकीय रूप से अयोग्य पाया जाए, तो कंपनी कानून के अनुसार समस्त देय राशि का भुगतान करके उसे कार्यमुक्त कर सकती है।'
    },
    {
      en: `The first ${POLICY.PROBATION_MONTHS} months are probation (extendable once, up to ${POLICY.PROBATION_MAX_MONTHS} months in all, by written notice); either side may end the service during probation with ${POLICY.PROBATION_NOTICE_DAYS} days' written notice. After confirmation, either side gives ${noticeDays} days' written notice or pay in lieu. If the employee leaves without serving the notice, wages for the unserved period may be recovered from final dues to the extent the law allows.`,
      hi: `प्रथम ${POLICY.PROBATION_MONTHS} माह परिवीक्षा अवधि हैं (लिखित सूचना द्वारा एक बार बढ़ाकर कुल अधिकतम ${POLICY.PROBATION_MAX_MONTHS} माह तक); परिवीक्षा में कोई भी पक्ष ${POLICY.PROBATION_NOTICE_DAYS} दिन की लिखित सूचना देकर सेवा समाप्त कर सकता है। पुष्टि के बाद कोई भी पक्ष ${noticeDays} दिन की लिखित सूचना या उसके बदले वेतन देगा। सूचना अवधि पूरी किए बिना सेवा छोड़ने पर बिना सेवा किए गए दिनों का वेतन, कानून द्वारा अनुमत सीमा तक, अंतिम देय राशि से वसूल किया जा सकता है।`
    }
  ]);

  add({ en: 'Uniform, turnout &amp; Company property', hi: 'वर्दी, पहनावा एवं कंपनी की संपत्ति' }, [
    {
      en: 'Report on duty in the full, clean and ironed Company uniform: shirt and trouser, cap/beret with badge, shoulder flashes, lanyard with whistle, belt, black polished shoes, black socks, name plate and a valid Company ID card.',
      hi: 'ड्यूटी पर पूरी, साफ एवं इस्त्री की हुई कंपनी वर्दी में उपस्थित हों: कमीज़-पतलून, बैज सहित टोपी/बेरे, शोल्डर फ्लैश, सीटी सहित लैनयार्ड, बेल्ट, काले पॉलिश किए जूते, काले मोज़े, नेम प्लेट एवं वैध कंपनी पहचान पत्र।'
    },
    {
      en: 'Be clean-shaven (except where a beard or turban is part of a person\'s faith), with neat short hair and trimmed nails. Slippers or sandals, civil jackets over the uniform, visible fancy jewellery and earphones are not allowed on post.',
      hi: 'दाढ़ी साफ रखें (जहाँ दाढ़ी या पगड़ी किसी की आस्था का अंग है, वहाँ छूट), बाल छोटे व सलीके से कटे तथा नाखून कटे हों। ड्यूटी पर चप्पल/सैंडल, वर्दी के ऊपर सादा जैकेट, दिखने वाले आभूषण तथा ईयरफोन की अनुमति नहीं है।'
    },
    {
      en: 'Uniform, ID card, badges and equipment are Company property and must be returned on leaving. Any recovery for loss or damage is made only after the employee has had an opportunity to explain, only up to the actual loss, and only as the law permits. Deductions for uniform are made only with the employee\'s written consent and as the law permits.',
      hi: 'वर्दी, पहचान पत्र, बैज एवं उपकरण कंपनी की संपत्ति हैं और सेवा छोड़ते समय लौटाने होंगे। हानि या क्षति की कोई भी वसूली कर्मचारी को स्पष्टीकरण का अवसर देने के बाद, केवल वास्तविक हानि तक तथा कानून द्वारा अनुमत सीमा में ही की जाएगी। वर्दी के लिए कटौती केवल कर्मचारी की लिखित सहमति से तथा कानून के अनुसार होगी।'
    }
  ]);

  add({ en: 'Duty hours, attendance &amp; leave', hi: 'ड्यूटी के घंटे, उपस्थिति एवं अवकाश' }, [
    {
      en: `Reach the post at least ${POLICY.REPORT_EARLY_MINUTES} minutes before the shift for briefing, checking locks and seals, the handover register and post equipment (torch, baton, keys, radio, registers). Take over and hand over in writing.`,
      hi: `शिफ्ट शुरू होने से कम से कम ${POLICY.REPORT_EARLY_MINUTES} मिनट पहले ब्रीफिंग, ताले/सील, हैंडओवर रजिस्टर तथा पोस्ट के उपकरणों (टॉर्च, डंडा, चाबियाँ, वॉकी-टॉकी, रजिस्टर) की जाँच के लिए पोस्ट पर पहुँचें। चार्ज लिखित रूप में लें और दें।`
    },
    {
      en: 'Never leave the post unattended until the authorised reliever arrives and signs the handover register. If the reliever is late, inform the Area Supervisor or Control Room at once and stay on duty until arrangements are made; the extra hours are paid as overtime. Leaving a post unattended is serious misconduct.',
      hi: 'अधिकृत रिलीवर के आने और हैंडओवर रजिस्टर पर हस्ताक्षर करने तक पोस्ट कभी खाली न छोड़ें। रिलीवर देर से आए तो तुरंत एरिया सुपरवाइज़र या कंट्रोल रूम को सूचित करें और व्यवस्था होने तक ड्यूटी पर रहें; अतिरिक्त घंटों का भुगतान ओवरटाइम के रूप में होगा। पोस्ट खाली छोड़ना गंभीर कदाचार है।'
    },
    {
      en: 'Attendance is verified through the client-certified attendance sheet, biometric records and the Company mobile app (selfie / GPS punch-in with your own Login ID and PIN). Keep your PIN private. Marking attendance for another person, or tampering with registers or app records, is serious misconduct.',
      hi: 'उपस्थिति की पुष्टि क्लाइंट द्वारा प्रमाणित उपस्थिति शीट, बायोमेट्रिक रिकॉर्ड तथा कंपनी मोबाइल ऐप (अपनी लॉगिन ID व PIN से सेल्फी / GPS पंच-इन) से होगी। अपना PIN गोपनीय रखें। किसी अन्य की उपस्थिति लगाना या रजिस्टर/ऐप रिकॉर्ड से छेड़छाड़ गंभीर कदाचार है।'
    },
    {
      en: `Reporting more than ${POLICY.REPORT_EARLY_MINUTES} minutes late without intimation is treated as late attendance and repeated lateness is dealt with under the Disciplinary Code. Wages are reduced only for the period of actual absence, as the law permits.`,
      hi: `सूचना दिए बिना ${POLICY.REPORT_EARLY_MINUTES} मिनट से अधिक देर से पहुँचना देर से उपस्थिति माना जाएगा तथा बार-बार देरी पर अनुशासन संहिता के अनुसार कार्यवाही होगी। वेतन में कटौती केवल वास्तविक अनुपस्थिति की अवधि के अनुपात में, कानून के अनुसार की जाएगी।`
    },
    {
      en: `Apply for leave in writing at least ${POLICY.LEAVE_APPLY_DAYS} days ahead, except in a medical or family emergency; the Area Supervisor or management approves it. Weekly off and leave are given as the law provides.`,
      hi: `चिकित्सकीय या पारिवारिक आपात स्थिति को छोड़कर, अवकाश के लिए कम से कम ${POLICY.LEAVE_APPLY_DAYS} दिन पहले लिखित आवेदन दें; स्वीकृति एरिया सुपरवाइज़र या प्रबंधन देगा। साप्ताहिक अवकाश एवं छुट्टियाँ कानून के अनुसार दी जाएँगी।`
    },
    {
      en: `If the employee stays absent for ${POLICY.ABSENCE_ABANDON_DAYS} or more consecutive days without leave or intimation, the Company will send a written notice to the last known address and mobile number asking the employee to return and explain. If there is no satisfactory reply, the service is treated as abandoned.`,
      hi: `यदि कर्मचारी बिना अवकाश या सूचना के लगातार ${POLICY.ABSENCE_ABANDON_DAYS} या अधिक दिन अनुपस्थित रहता/रहती है, तो कंपनी अंतिम ज्ञात पते व मोबाइल नंबर पर लौटने तथा स्पष्टीकरण देने हेतु लिखित सूचना भेजेगी। संतोषजनक उत्तर न मिलने पर सेवा स्वयं छोड़ी हुई मानी जाएगी।`
    }
  ]);

  add({ en: 'Duty procedures (SOP)', hi: 'ड्यूटी की कार्य-प्रणाली (SOP)' }, [
    { en: 'Stay physically and mentally alert for the whole shift. Sleeping, dozing, lying down, sitting with feet up or hiding in blind spots during duty is not allowed.', hi: 'पूरी शिफ्ट में शारीरिक व मानसिक रूप से सतर्क रहें। ड्यूटी के समय सोना, ऊँघना, लेटना, पैर फैलाकर बैठना या अंधे कोनों में छिपना मना है।' },
    { en: 'Keep your personal mobile on silent inside the pocket. Videos, reels, games, music and long personal calls on gate or patrol duty are not allowed. Use the phone only for official calls to supervisors, client officers or emergency services.', hi: 'निजी मोबाइल साइलेंट पर जेब में रखें। गेट या गश्त की ड्यूटी में वीडियो, रील, गेम, संगीत तथा लंबी निजी बातचीत मना है। फोन का उपयोग केवल सुपरवाइज़र, क्लाइंट अधिकारी या आपातकालीन सेवाओं से कार्यालयीन संपर्क के लिए करें।' },
    { en: 'Allow no person, vendor or vehicle into the premises without a valid gate pass or verified prior appointment, and a full entry in the Visitor / Vehicle Register (name, mobile, purpose, time in, vehicle number, signature). Be polite but firm with everyone.', hi: 'वैध गेट पास या सत्यापित पूर्व अनुमति तथा विज़िटर / वाहन रजिस्टर में पूरी प्रविष्टि (नाम, मोबाइल, उद्देश्य, समय, वाहन नंबर, हस्ताक्षर) के बिना किसी व्यक्ति, विक्रेता या वाहन को परिसर में प्रवेश न दें। सभी से विनम्र किंतु दृढ़ व्यवहार रखें।' },
    { en: 'Check every incoming and outgoing parcel, raw material, scrap, tool or asset against a Material Gate Pass / challan signed by the client\'s authorised person. Stop any mismatch or unauthorised removal at the gate and report it to the client\'s security officer and the Company supervisor.', hi: 'आने-जाने वाले प्रत्येक पार्सल, कच्चे माल, स्क्रैप, औज़ार या संपत्ति का मिलान क्लाइंट के अधिकृत व्यक्ति द्वारा हस्ताक्षरित मैटेरियल गेट पास / चालान से करें। मात्रा में अंतर या अनधिकृत निकासी को गेट पर रोकें और क्लाइंट के सुरक्षा अधिकारी तथा कंपनी सुपरवाइज़र को सूचित करें।' },
    { en: 'On night shifts, patrol the perimeter every hour, check boundary walls, warehouses, server rooms, electrical panels, parking and water valves, and record the timings in the patrol log, QR checkpoint system or Company app. Scan each QR checkpoint yourself at the checkpoint; scanning from a photo or for someone else is misconduct. Never switch off essential lights or interfere with CCTV.', hi: 'रात की शिफ्ट में हर घंटे परिसर की गश्त करें, चारदीवारी, गोदाम, सर्वर रूम, विद्युत पैनल, पार्किंग व पानी के वाल्व जाँचें तथा समय गश्त लॉग, QR चेकपॉइंट प्रणाली या कंपनी ऐप में दर्ज करें। हर QR चेकपॉइंट को स्वयं मौके पर स्कैन करें; फोटो से या किसी अन्य के लिए स्कैन करना कदाचार है। आवश्यक बत्तियाँ कभी बंद न करें और CCTV से छेड़छाड़ न करें।' },
    { en: 'Consuming or carrying alcohol, gutkha, pan masala, cigarettes, bidi, narcotics or any intoxicant, or reporting for duty under their influence, is not allowed. Spitting in or around the client premises is not allowed.', hi: 'शराब, गुटखा, पान मसाला, सिगरेट, बीड़ी, नशीले पदार्थ या किसी भी नशे का सेवन/साथ रखना अथवा उनके प्रभाव में ड्यूटी पर आना मना है। क्लाइंट परिसर के अंदर या आसपास थूकना मना है।' },
    { en: 'Report every incident, near miss, theft, fire, accident or suspicious activity at once to the supervisor or Control Room and enter it in the incident / occurrence register (with photographs where safe). Never hide or alter a record.', hi: 'प्रत्येक घटना, निकट-दुर्घटना, चोरी, आग, दुर्घटना या संदिग्ध गतिविधि की सूचना तुरंत सुपरवाइज़र या कंट्रोल रूम को दें और घटना/उपस्थिति रजिस्टर में दर्ज करें (जहाँ सुरक्षित हो, फोटो सहित)। कोई रिकॉर्ड कभी न छिपाएँ और न बदलें।' }
  ]);

  if (armed || supervisor || housekeeping || bouncer || pso) {
    const items: Tx[] = [];
    if (armed) {
      items.push(
        { en: 'Always carry the original valid Arms Licence and the Company weapon-deployment authorisation on duty. Duty with an expired licence is prohibited; report the expiry date to the office 60 days before it falls due.', hi: 'ड्यूटी पर हमेशा मूल वैध शस्त्र लाइसेंस तथा कंपनी का हथियार-तैनाती प्राधिकार पत्र साथ रखें। समाप्त लाइसेंस पर ड्यूटी वर्जित है; समाप्ति तिथि से 60 दिन पहले कार्यालय को सूचित करें।' },
        { en: 'The firearm stays in the gunman\'s personal custody, properly slung and safe/unloaded as per client protocol, and is never handed to anyone who is not authorised, including another guard.', hi: 'बंदूक गनमैन की निजी अभिरक्षा में रहेगी, उचित प्रकार से लटकी हुई तथा क्लाइंट प्रोटोकॉल के अनुसार सुरक्षित/अनलोडेड, और किसी अनधिकृत व्यक्ति (दूसरे गार्ड सहित) को कभी नहीं दी जाएगी।' },
        { en: 'Count and record ammunition in the Arms Register at every shift handover. Firing or showing the weapon is allowed only within the right of private defence under Sections 34 to 44 of the Bharatiya Nyaya Sanhita, 2023, as a last resort; report any use at once.', hi: 'प्रत्येक शिफ्ट हैंडओवर पर कारतूस गिनकर शस्त्र रजिस्टर में दर्ज करें। हथियार चलाना या दिखाना केवल भारतीय न्याय संहिता, 2023 की धारा 34 से 44 के अंतर्गत निजी प्रतिरक्षा के अधिकार की सीमा में, अंतिम उपाय के रूप में ही मान्य है; किसी भी उपयोग की सूचना तुरंत दें।' },
        { en: 'Report any loss, damage or accidental discharge of the weapon or ammunition immediately. Responsibility is decided after an inquiry, as per law.', hi: 'हथियार या कारतूस की किसी भी हानि, क्षति या आकस्मिक फायर की सूचना तुरंत दें। जिम्मेदारी का निर्धारण जाँच के बाद कानून के अनुसार होगा।' }
      );
    }
    if (supervisor) {
      items.push(
        { en: 'Inspect all assigned posts daily, verify guard turnout and attendance, maintain the daily muster roll, arrange timely relievers, resolve client complaints promptly, keep patrol and incident registers checked, and send verified attendance sheets to the Head Office by the 1st of every month.', hi: 'सौंपी गई सभी पोस्टों का प्रतिदिन निरीक्षण करें, गार्डों के पहनावे व उपस्थिति की जाँच करें, दैनिक मस्टर रोल रखें, समय पर रिलीवर की व्यवस्था करें, क्लाइंट शिकायतों का शीघ्र समाधान करें, गश्त व घटना रजिस्टरों की जाँच रखें तथा प्रत्येक माह की 1 तारीख तक सत्यापित उपस्थिति शीट मुख्य कार्यालय को भेजें।' },
        { en: 'Records signed by a supervisor must be true. Report any misconduct, shortage or safety risk to the office without delay.', hi: 'सुपरवाइज़र द्वारा हस्ताक्षरित रिकॉर्ड सत्य होने चाहिए। किसी भी कदाचार, कमी या सुरक्षा जोखिम की सूचना बिना देरी कार्यालय को दें।' }
      );
    }
    if (housekeeping) {
      items.push(
        { en: 'Follow the scheduled cleaning checklists, use proper protective equipment (gloves, masks, safety shoes) with chemicals, never mix chemicals, place &ldquo;Wet Floor&rdquo; signs while mopping, separate dry and wet waste, and report any plumbing, electrical or structural damage or injury at once.', hi: 'निर्धारित सफाई चेकलिस्ट का पालन करें, रसायनों के साथ उचित सुरक्षा उपकरण (दस्ताने, मास्क, सुरक्षा जूते) उपयोग करें, रसायनों को कभी न मिलाएँ, पोछा लगाते समय &ldquo;Wet Floor&rdquo; बोर्ड लगाएँ, सूखा व गीला कचरा अलग रखें तथा प्लंबिंग, बिजली या संरचना की क्षति अथवा चोट की सूचना तुरंत दें।' }
      );
    }
    if (bouncer) {
      items.push(
        { en: 'Use only the minimum force that is lawful and necessary. No abuse, discrimination, harassment or violence. Do not carry any weapon unless it is licensed and authorised. Frisk or search women only through women staff. Coordinate with the client\'s security and the police, and record every incident.', hi: 'केवल कानूनन आवश्यक न्यूनतम बल का प्रयोग करें। गाली-गलौज, भेदभाव, उत्पीड़न या हिंसा नहीं। लाइसेंस व अधिकार के बिना कोई हथियार न रखें। महिलाओं की तलाशी केवल महिला स्टाफ से कराएँ। क्लाइंट की सुरक्षा व पुलिस से समन्वय रखें और हर घटना दर्ज करें।' }
      );
    }
    if (pso) {
      items.push(
        { en: 'Keep the protectee\'s schedule, location and personal information strictly confidential. Follow the protection plan briefed by the supervisor, do not run personal errands during duty, and report any threat or suspicious activity immediately.', hi: 'संरक्षित व्यक्ति का कार्यक्रम, स्थान तथा निजी जानकारी पूर्णतः गोपनीय रखें। सुपरवाइज़र द्वारा बताई गई सुरक्षा योजना का पालन करें, ड्यूटी में निजी काम न करें तथा किसी भी खतरे या संदिग्ध गतिविधि की सूचना तुरंत दें।' }
      );
    }
    add({ en: `Special rules for ${esc(cx.designation)}`, hi: `${esc(cx.designation)} के लिए विशेष नियम` }, items);
  }

  add({ en: 'Emergencies, confidentiality &amp; data', hi: 'आपातकाल, गोपनीयता एवं डेटा' }, [
    { en: `In case of fire, theft, trespass, accident or medical emergency: (1) raise the alarm and protect human life first; (2) use the nearest fire extinguisher only if trained and it is safe; (3) inform the client management, the Company Control Room (${phone}), Police (${em.police}), Fire Brigade (${em.fire}) or Ambulance (${em.ambulance}); (4) secure the scene and preserve evidence until the authorities arrive.`, hi: `आग, चोरी, अनधिकृत प्रवेश, दुर्घटना या चिकित्सकीय आपात स्थिति में: (1) अलार्म बजाएँ और पहले मानव जीवन की रक्षा करें; (2) प्रशिक्षित होने और सुरक्षित होने पर ही निकटतम अग्निशामक का प्रयोग करें; (3) क्लाइंट प्रबंधन, कंपनी कंट्रोल रूम (${phone}), पुलिस (${em.police}), दमकल (${em.fire}) या एम्बुलेंस (${em.ambulance}) को सूचित करें; (4) अधिकारियों के आने तक घटनास्थल सुरक्षित रखें व साक्ष्य संरक्षित रखें।` },
    { en: 'Do not disclose, photograph, record or share confidential information about client operations, security layout, CCTV blind spots, VIP movements, cash-in-transit timings, or the Company\'s billing and payroll data with any outsider, media or competitor. A breach may lead to legal action.', hi: 'क्लाइंट के कार्य, सुरक्षा व्यवस्था, CCTV के अंधे कोनों, VIP आवाजाही, नकदी परिवहन के समय या कंपनी के बिलिंग/वेतन डेटा की गोपनीय जानकारी किसी बाहरी व्यक्ति, मीडिया या प्रतिस्पर्धी को न बताएँ, न उसकी फोटो/रिकॉर्डिंग करें और न साझा करें। उल्लंघन पर कानूनी कार्यवाही हो सकती है।' },
    { en: 'The employee consents to the Company using the attendance / patrol app, selfie, GPS location during duty hours, ID documents and photographs only for duty verification, payroll, statutory compliance and client verification, and to the Company keeping them securely as required by law.', hi: 'कर्मचारी कंपनी को उपस्थिति/गश्त ऐप, सेल्फी, ड्यूटी के घंटों के दौरान GPS लोकेशन, पहचान दस्तावेज़ व फोटो का उपयोग केवल ड्यूटी सत्यापन, वेतन, वैधानिक अनुपालन एवं क्लाइंट सत्यापन के लिए करने तथा उन्हें कानून के अनुसार सुरक्षित रखने की सहमति देता/देती है।' }
  ]);

  add({ en: 'Wages &amp; deductions', hi: 'वेतन एवं कटौतियाँ' }, [
    { en: `Wages are calculated on the duties actually worked and are paid into the employee's bank account every month within the time limit of the Code on Wages, 2019 (by the ${POLICY.WAGE_DAY}th of the following month). Wages are not held back because a client has not paid the Company. A wage slip is given every month. Wages are not less than the minimum wage notified for the employee's skill category and zone.`, hi: `वेतन वास्तव में की गई ड्यूटी के आधार पर गिना जाएगा और वेतन संहिता, 2019 की समय-सीमा के भीतर (अगले माह की ${POLICY.WAGE_DAY} तारीख तक) प्रत्येक माह कर्मचारी के बैंक खाते में दिया जाएगा। क्लाइंट द्वारा कंपनी को भुगतान न करने के कारण वेतन नहीं रोका जाएगा। प्रत्येक माह वेतन पर्ची दी जाएगी। वेतन कर्मचारी की कौशल श्रेणी व क्षेत्र के लिए अधिसूचित न्यूनतम मजदूरी से कम नहीं होगा।` },
    { en: 'Statutory contributions are deducted and deposited as the law requires: at present EPF at 12% and ESIC at 0.75% of wages from the employee, plus Professional Tax or other levy where applicable. The Company pays its own share as required by law. The UAN / ESIC details are given to the employee.', hi: 'वैधानिक अंशदान कानून के अनुसार काटकर जमा किए जाएँगे: वर्तमान में कर्मचारी की ओर से वेतन का 12% ईपीएफ व 0.75% ईएसआईसी, तथा जहाँ लागू हो वहाँ व्यावसायिक कर या अन्य उपकर। कंपनी अपना अंश कानून के अनुसार जमा करेगी। UAN / ESIC का विवरण कर्मचारी को दिया जाएगा।' },
    { en: 'Overtime must be ordered or authorised in advance by the Area Supervisor or management and entered on the overtime sheet or duty slip. Recorded overtime is paid at twice the normal rate of wages, as the Code on Wages, 2019 requires.', hi: 'ओवरटाइम का आदेश या पूर्व स्वीकृति एरिया सुपरवाइज़र या प्रबंधन द्वारा दी जानी चाहिए तथा उसे ओवरटाइम शीट या ड्यूटी स्लिप में दर्ज किया जाना चाहिए। दर्ज ओवरटाइम का भुगतान, वेतन संहिता, 2019 की अपेक्षा के अनुसार, सामान्य वेतन दर के दोगुने पर किया जाएगा।' },
    { en: `Only deductions the law allows are made: statutory contributions and taxes, written advances, wages for the period of absence (in proportion to the absence), fines under the Disciplinary Code, recovery for proven loss or damage of goods or money entrusted to the employee (not more than the actual loss, and only after a chance to explain), and facilities the employee has accepted. Total deductions in a wage period will not exceed ${POLICY.DEDUCTION_CAP_PCT}% of the wages.`, hi: `केवल वही कटौतियाँ की जाएँगी जो कानून में अनुमत हैं: वैधानिक अंशदान व कर, लिखित अग्रिम, अनुपस्थिति की अवधि के अनुपात में वेतन, अनुशासन संहिता के अंतर्गत जुर्माना, कर्मचारी को सौंपे गए माल या धन की सिद्ध हानि/क्षति की वसूली (वास्तविक हानि से अधिक नहीं और स्पष्टीकरण का अवसर देने के बाद ही), तथा कर्मचारी द्वारा स्वीकार की गई सुविधाएँ। किसी वेतन अवधि में कुल कटौती वेतन के ${POLICY.DEDUCTION_CAP_PCT}% से अधिक नहीं होगी।` }
  ]);

  return sections;
}

function disciplineTable(lang: DocLang): string {
  const rows: { m: Tx; a: Tx }[] = [
    { m: { en: `Reporting more than ${POLICY.REPORT_EARLY_MINUTES} minutes late without intimation`, hi: `सूचना दिए बिना ${POLICY.REPORT_EARLY_MINUTES} मिनट से अधिक देर से आना` }, a: { en: 'Written warning; repeated: fine (within the legal limit) or loss of pay for the absent period; persistent: removal from site.', hi: 'लिखित चेतावनी; बार-बार होने पर: जुर्माना (कानूनी सीमा में) या अनुपस्थित अवधि का वेतन कटौती; लगातार होने पर: साइट से हटाना।' } },
    { m: { en: 'Incomplete uniform, unpolished shoes, unshaven, poor turnout', hi: 'अधूरी वर्दी, बिना पॉलिश जूते, दाढ़ी न बनाना, खराब पहनावा' }, a: { en: 'Warning and removal from the shift until corrected; repeated: fine (within the legal limit).', hi: 'चेतावनी और सुधार होने तक शिफ्ट से हटाना; बार-बार होने पर: जुर्माना (कानूनी सीमा में)।' } },
    { m: { en: 'Using the mobile phone for entertainment or personal calls on post', hi: 'पोस्ट पर मनोरंजन या निजी कॉल के लिए मोबाइल का उपयोग' }, a: { en: 'Warning; repeated: fine (within the legal limit); persistent: suspension.', hi: 'चेतावनी; बार-बार होने पर: जुर्माना (कानूनी सीमा में); लगातार होने पर: निलंबन।' } },
    { m: { en: 'Sleeping, dozing or sitting idle away from post during duty', hi: 'ड्यूटी में सोना, ऊँघना या पोस्ट से दूर निष्क्रिय बैठना' }, a: { en: 'Loss of pay for the period; written warning; repeated: termination after inquiry.', hi: 'उस अवधि का वेतन कटौती; लिखित चेतावनी; बार-बार होने पर: जाँच के बाद सेवा समाप्ति।' } },
    { m: { en: 'Leaving the post unattended before the authorised reliever arrives', hi: 'अधिकृत रिलीवर के आने से पहले पोस्ट खाली छोड़ना' }, a: { en: 'Serious misconduct: suspension and termination after inquiry; loss of pay for the period of absence.', hi: 'गंभीर कदाचार: जाँच के बाद निलंबन व सेवा समाप्ति; अनुपस्थिति की अवधि का वेतन कटौती।' } },
    { m: { en: 'Gutkha, tobacco, pan masala, smoking or spitting on the premises', hi: 'परिसर में गुटखा, तंबाकू, पान मसाला, धूम्रपान या थूकना' }, a: { en: 'Warning; repeated: fine (within the legal limit) and removal from the client site.', hi: 'चेतावनी; बार-बार होने पर: जुर्माना (कानूनी सीमा में) व क्लाइंट साइट से हटाना।' } },
    { m: { en: 'Reporting for duty under the influence of alcohol or narcotics', hi: 'शराब या नशे के प्रभाव में ड्यूटी पर आना' }, a: { en: 'Serious misconduct: removed from duty at once; dismissal after inquiry; police handover where required.', hi: 'गंभीर कदाचार: तुरंत ड्यूटी से हटाना; जाँच के बाद बर्खास्तगी; आवश्यक होने पर पुलिस को सौंपना।' } },
    { m: { en: 'Theft, pilferage, collusion with outsiders, wilful damage to client property', hi: 'चोरी, हेराफेरी, बाहरी लोगों से मिलीभगत, क्लाइंट संपत्ति को जानबूझकर नुकसान' }, a: { en: 'Dismissal after inquiry; recovery of the proven loss as the law permits; police complaint / FIR.', hi: 'जाँच के बाद बर्खास्तगी; सिद्ध हानि की वसूली कानून की अनुमति के अनुसार; पुलिस शिकायत / FIR।' } },
    { m: { en: 'Misbehaviour, abuse, harassment or insubordination towards client staff or supervisors', hi: 'क्लाइंट स्टाफ या सुपरवाइज़र से दुर्व्यवहार, गाली-गलौज, उत्पीड़न या अवज्ञा' }, a: { en: 'Suspension; termination after inquiry depending on seriousness.', hi: 'निलंबन; गंभीरता के अनुसार जाँच के बाद सेवा समाप्ति।' } },
    { m: { en: 'Proxy attendance; tampering with registers, app or QR records; false reports', hi: 'दूसरे की उपस्थिति लगाना; रजिस्टर, ऐप या QR रिकॉर्ड से छेड़छाड़; झूठी रिपोर्ट' }, a: { en: 'Dismissal after inquiry.', hi: 'जाँच के बाद बर्खास्तगी।' } },
    { m: { en: 'Negligent weapon handling, or armed duty with an expired Arms Licence (gunman)', hi: 'हथियार के रखरखाव में लापरवाही, या समाप्त शस्त्र लाइसेंस पर सशस्त्र ड्यूटी (गनमैन)' }, a: { en: 'Immediate removal from armed duty; report to the licensing authority; termination after inquiry.', hi: 'सशस्त्र ड्यूटी से तुरंत हटाना; लाइसेंस प्राधिकारी को सूचना; जाँच के बाद सेवा समाप्ति।' } }
  ];
  const head = `<tr><th style="width:6mm">#</th><th style="width:42%">${L(lang, { en: 'Misconduct', hi: 'कदाचार' })}</th><th>${L(lang, { en: 'Possible action (after due inquiry)', hi: 'संभावित कार्यवाही (उचित जाँच के बाद)' })}</th></tr>`;
  const body = rows.map((r, i) => `<tr><td>${i + 1}</td><td>${L(lang, r.m)}</td><td>${L(lang, r.a)}</td></tr>`).join('');
  return `<table class="disc">${head}${body}</table>`;
}

function termsDoc(cx: Ctx): string {
  const { lang, c, g } = cx;
  const sections = termsSections(cx);
  const body = sections.map((s) => secTitle(lang, s.n, s.title) + clauseTable(lang, s.items)).join('');
  const dn = String(sections.length + 1);
  const gn = String(sections.length + 2);

  const fineRules: Clause[] = [
    {
      n: `${dn}.1`,
      tx: {
        en: 'No punishment is given without a fair inquiry. The employee is told in writing what is alleged and is given a reasonable opportunity to explain before any fine, suspension or termination. Possible actions are: warning, fine, loss of pay for the period of absence, suspension, transfer, termination or dismissal.',
        hi: 'निष्पक्ष जाँच के बिना कोई दंड नहीं दिया जाएगा। जुर्माना, निलंबन या सेवा समाप्ति से पहले कर्मचारी को लिखित रूप में आरोप बताए जाएँगे और स्पष्टीकरण का उचित अवसर दिया जाएगा। संभावित कार्यवाही: चेतावनी, जुर्माना, अनुपस्थिति की अवधि का वेतन कटौती, निलंबन, स्थानांतरण, सेवा समाप्ति या बर्खास्तगी।'
      }
    },
    {
      n: `${dn}.2`,
      tx: {
        en: `A fine can be imposed only for the acts and omissions listed in this code, which the Company displays at its office and sites. The total fine in a wage period will not exceed ${POLICY.FINE_CAP_PCT}% of the wages for that period, is recorded in the Fine Register, and is used for the welfare of employees as the Code on Wages, 2019 requires.`,
        hi: `जुर्माना केवल इस संहिता में सूचीबद्ध कृत्यों/चूकों पर ही लगाया जा सकता है, जिसे कंपनी अपने कार्यालय व साइटों पर प्रदर्शित करेगी। किसी वेतन अवधि में कुल जुर्माना उस अवधि के वेतन के ${POLICY.FINE_CAP_PCT}% से अधिक नहीं होगा, जुर्माना रजिस्टर में दर्ज होगा तथा वेतन संहिता, 2019 की अपेक्षा के अनुसार कर्मचारियों के कल्याण में उपयोग किया जाएगा।`
      }
    }
  ];

  const general: Clause[] = [
    { n: `${gn}.1`, tx: { en: 'While in the Company\'s service the employee will not take any other job, security assignment or business. The employee will not take part in, or incite, any illegal strike, go-slow or work stoppage at a client site. Rights that the law gives to employees, including the right to form or join a lawful union, are not affected.', hi: 'कंपनी की सेवा के दौरान कर्मचारी कोई अन्य नौकरी, सुरक्षा कार्य या व्यवसाय नहीं करेगा/करेगी। कर्मचारी क्लाइंट साइट पर किसी अवैध हड़ताल, धीमी गति से कार्य या कार्य रोकने में भाग नहीं लेगा/लेगी और न उकसाएगा/उकसाएगी। कानून द्वारा कर्मचारियों को दिए गए अधिकार, जिनमें वैध श्रमिक संगठन बनाने या उसमें शामिल होने का अधिकार भी है, प्रभावित नहीं होंगे।' } },
    { n: `${gn}.2`, tx: { en: 'Treat everyone with respect. Harassment of any kind (including sexual harassment), discrimination and violence are not tolerated. Complaints may be made in writing to the Director and will be handled as the law requires.', hi: 'सभी के साथ सम्मानपूर्वक व्यवहार करें। किसी भी प्रकार का उत्पीड़न (यौन उत्पीड़न सहित), भेदभाव और हिंसा सहन नहीं की जाएगी। शिकायत निदेशक को लिखित में दी जा सकती है और उसका निपटारा कानून के अनुसार होगा।' } },
    { n: `${gn}.3`, tx: { en: 'A grievance about wages, duty or treatment may be given in writing to the office; the Company will reply within a reasonable time and through the grievance mechanism the law requires, where it applies.', hi: 'वेतन, ड्यूटी या व्यवहार से संबंधित शिकायत कार्यालय को लिखित में दी जा सकती है; कंपनी उचित समय में तथा, जहाँ लागू हो, कानून द्वारा अपेक्षित शिकायत निवारण व्यवस्था के माध्यम से उत्तर देगी।' } },
    { n: `${gn}.4`, tx: { en: `Disputes arising from the employment are subject to the jurisdiction of the courts and labour authorities at ${POLICY.JURISDICTION_EN}, as the law provides.`, hi: `नियोजन से उत्पन्न विवाद कानून के अनुसार ${POLICY.JURISDICTION_HI} के न्यायालयों एवं श्रम प्राधिकारियों के क्षेत्राधिकार में रहेंगे।` } },
    { n: `${gn}.5`, tx: { en: 'The Company may revise these rules to follow changes in law or client requirements and will tell employees of the change. These rules were read out and explained to the employee in Hindi. If the Hindi and English texts differ, the Hindi text prevails.', hi: 'कानून या क्लाइंट की आवश्यकताओं में परिवर्तन के अनुरूप कंपनी इन नियमों में संशोधन कर सकती है और कर्मचारियों को उसकी सूचना देगी। ये नियम कर्मचारी को हिंदी में पढ़कर समझाए गए हैं। हिंदी व अंग्रेज़ी पाठ में अंतर होने पर हिंदी पाठ मान्य होगा।' } }
  ];

  return `<section class="doc ${lang}">
  ${letterhead(lang, c, cx.logoSrc)}
  ${title(cx, { en: 'TERMS OF SERVICE &amp; DUTY RULES', hi: 'सेवा शर्तें एवं ड्यूटी नियम' }, `${L(lang === 'both' ? 'en' : lang, { en: 'Employee', hi: 'कर्मचारी' })}: <b>${esc(g.full_name)}</b> (${esc(g.id)})<br>${L(lang === 'both' ? 'en' : lang, { en: 'Designation', hi: 'पद' })}: <b>${esc(cx.designation)}</b><br>${L(lang === 'both' ? 'en' : lang, { en: 'Issued', hi: 'जारी' })}: ${esc(cx.issueFmt)}`)}
  ${body}
  ${secTitle(lang, dn, { en: 'Disciplinary code', hi: 'अनुशासन संहिता' })}
  ${clauseTable(lang, fineRules.slice(0, 1))}
  ${disciplineTable(lang)}
  ${clauseTable(lang, fineRules.slice(1))}
  ${secTitle(lang, gn, { en: 'General', hi: 'सामान्य' })}
  ${clauseTable(lang, general)}
  <div class="note">${L(lang === 'both' ? 'en' : lang, { en: 'The employee signs the Undertaking &amp; Acceptance form as proof of having read and understood these rules.', hi: 'इन नियमों को पढ़ने व समझने के प्रमाण स्वरूप कर्मचारी स्वीकृति पत्र पर हस्ताक्षर करेगा/करेगी।' })}</div>
  ${signBlock(cx, { en: 'Employee Signature', hi: 'कर्मचारी के हस्ताक्षर' }, { en: 'Authorised Signatory', hi: 'अधिकृत हस्ताक्षरकर्ता' })}
</section>`;
}

/* ------------------------------------------------------------------ 4. undertaking &amp; acceptance */

function undertakingDoc(cx: Ctx): string {
  const { lang, c, g } = cx;
  const addr = [g.address, g.district, g.state, g.pin_code].filter(Boolean).join(', ');

  const items: Clause[] = [
    { en: 'I will follow the lawful orders and instructions given by my officers.', hi: 'मैं अधिकारियों द्वारा दिए जाने वाले वैध आदेशों एवं निर्देशों का पालन करूँगा/करूँगी।' },
    { en: 'I will not associate with any unlawful organisation.', hi: 'मैं किसी भी गैरकानूनी संगठन से संबंध नहीं रखूँगा/रखूँगी।' },
    { en: 'I will not take part in, or incite, any illegal strike, go-slow or work stoppage. My lawful rights as an employee are not affected by this.', hi: 'मैं किसी भी अवैध हड़ताल, धीमी गति से कार्य या कार्य-बंदी में न भाग लूँगा/लूँगी और न किसी को उकसाऊँगा/उकसाऊँगी। इससे कर्मचारी के रूप में मेरे वैध अधिकार प्रभावित नहीं होते।' },
    { en: 'I will perform my duty properly and keep up the quality of my work.', hi: 'मैं अपनी ड्यूटी सुचारु रूप से करूँगा/करूँगी तथा अपने कार्य की गुणवत्ता बनाए रखूँगा/रखूँगी।' },
    { en: 'I will give full cooperation to my officers and colleagues, stay away from any obstruction of work, and not support others in doing so.', hi: 'मैं अपने पदाधिकारियों व सहकर्मियों को पूरा सहयोग दूँगा/दूँगी, कार्य में किसी भी प्रकार की बाधा से दूर रहूँगा/रहूँगी और अन्य सहकर्मियों को भी ऐसा करने से रोकूँगा/रोकूँगी।' },
    { en: 'During my duty I am responsible for protecting all lawful movable and immovable property at the duty site.', hi: 'मेरी ड्यूटी के दौरान ड्यूटी स्थल की सभी वैध चल व अचल संपत्ति की रक्षा का दायित्व मुझ पर होगा।' },
    { en: 'I will not take or give any bribe or money in any form and will do my work honestly.', hi: 'मैं किसी भी प्रकार से रिश्वत अथवा पैसे का लेन-देन नहीं करूँगा/करूँगी तथा अपना कार्य पूरी ईमानदारी से करूँगा/करूँगी।' },
    { en: 'I will not remain absent without sanctioned leave. If I do, the management is free to take action under the rules, after giving me an opportunity to explain.', hi: 'मैं बिना स्वीकृत अवकाश के अनुपस्थित नहीं रहूँगा/रहूँगी। ऐसा करने पर प्रबंधन मुझे स्पष्टीकरण का अवसर देकर नियमों के अनुसार कार्यवाही करने के लिए स्वतंत्र रहेगा।' },
    { en: 'I will not use any intoxicant during duty. If I am found intoxicated, I am liable to punishment under the rules.', hi: 'मैं अपने कार्य समय के दौरान किसी भी प्रकार का नशा नहीं करूँगा/करूँगी। नशे की दशा में पाए जाने पर मैं नियमों के अनुसार दंड का भागी रहूँगा/रहूँगी।' },
    { en: 'I will follow the rules in force at the work site, and if I do not, the management may take action under the rules.', hi: 'मैं कार्यस्थल पर लागू नियमों का पालन करूँगा/करूँगी तथा ऐसा न करने पर प्रबंधन नियमों के अनुसार मेरे विरुद्ध कार्यवाही करने के लिए स्वतंत्र रहेगा।' },
    { en: 'I promise not to do any unlawful act at the work site.', hi: 'मैं कार्यस्थल पर कोई भी गैरकानूनी कार्य न करने का वचन देता/देती हूँ।' },
    { en: 'I will not give any information about the organisation\'s confidential matters to any unknown person and will keep confidentiality fully.', hi: 'मैं संस्था के किसी भी गोपनीय विषय के बारे में किसी अपरिचित व्यक्ति को जानकारी नहीं दूँगा/दूँगी तथा गोपनीयता का पूर्ण पालन करूँगा/करूँगी।' },
    { en: 'If my work is found unsatisfactory, the management may end my service under the rules, after giving me an opportunity to explain, and I accept this.', hi: 'मेरा कार्य संतोषजनक न पाए जाने पर, मुझे स्पष्टीकरण का अवसर देने के बाद, प्रबंधन नियमों के अनुसार मेरी सेवा समाप्त करने के लिए स्वतंत्र रहेगा, यह मुझे मान्य है।' },
    { en: 'I have received the Terms of Service &amp; Duty Rules. They were read out and explained to me in Hindi, I have understood them, and I agree to follow them.', hi: 'मुझे सेवा शर्तें एवं ड्यूटी नियम प्राप्त हो गए हैं। उन्हें मुझे हिंदी में पढ़कर समझाया गया है, मैं उन्हें समझ गया/गई हूँ और उनका पालन करने के लिए सहमत हूँ।' },
    { en: 'I consent to the use of the attendance / patrol app, selfie and GPS location during duty hours, and of my documents and photographs, for the purposes stated in the Terms of Service.', hi: 'मैं सेवा शर्तों में बताए उद्देश्यों के लिए ड्यूटी के घंटों में उपस्थिति/गश्त ऐप, सेल्फी व GPS लोकेशन तथा अपने दस्तावेज़ों व फोटो के उपयोग की सहमति देता/देती हूँ।' },
    { en: 'I have not paid any money to anyone for obtaining this job.', hi: 'इस नौकरी को पाने के लिए मैंने किसी को कोई धन नहीं दिया है।' },
    { en: 'I will return all Company property (uniform, ID card, badges, equipment) when I leave the service.', hi: 'सेवा छोड़ते समय मैं कंपनी की समस्त संपत्ति (वर्दी, पहचान पत्र, बैज, उपकरण) लौटा दूँगा/दूँगी।' },
    { en: 'If the Company provides accommodation, I will stay in it and will not keep my family there without the management\'s permission.', hi: 'यदि कंपनी आवास उपलब्ध कराती है, तो मैं उसी में रहूँगा/रहूँगी तथा प्रबंधन की अनुमति के बिना अपने परिवार को साथ नहीं रखूँगा/रखूँगी।' }
  ].map((tx, i) => ({ n: String(i + 1), tx }));

  const intro: Tx = {
    en: `I, <b>${esc(g.full_name)}</b>, ${g.father_name ? `S/o <b>${esc(g.father_name)}</b>, ` : ''}resident of <b>${esc(addr) || '______________________________'}</b>, solemnly affirm and undertake of my own free will that I will follow the rules below connected with my work:`,
    hi: `मैं, <b>${esc(g.full_name)}</b>, ${g.father_name ? `पिता <b>${esc(g.father_name)}</b>, ` : ''}निवासी <b>${esc(addr) || '______________________________'}</b>, शपथपूर्वक स्वेच्छा से स्वीकार करता/करती हूँ कि मैं अपने कार्य से संबंधित निम्नलिखित नियमों का पालन करूँगा/करूँगी:`
  };
  const closing: Tx = {
    en: 'I give this undertaking of my own free will and without any pressure. I accept the rules and promises given above.',
    hi: 'मैं यह स्वीकृति पत्र अपनी स्वेच्छा से तथा बिना किसी दबाव के दे रहा/रही हूँ। मैं उपर दिए गए नियम तथा वचन मान्य करता/करती हूँ।'
  };

  return `<section class="doc ${lang}">
  ${letterhead(lang, c, cx.logoSrc)}
  ${title(cx, { en: 'UNDERTAKING &amp; ACCEPTANCE', hi: 'स्वीकृति पत्र' }, `${L(lang === 'both' ? 'en' : lang, { en: 'Employee UID', hi: 'कर्मचारी UID' })}: <b>${esc(g.id)}</b><br>${L(lang === 'both' ? 'en' : lang, { en: 'Date', hi: 'दिनांक' })}: <b>${esc(cx.issueFmt)}</b>`)}
  ${P(lang, intro)}
  ${clauseTable(lang, items)}
  ${P(lang, closing)}

  <div class="three">
    <div class="s"><div class="thumb">${L(lang === 'both' ? 'en' : lang, { en: 'Left thumb impression', hi: 'बाएँ हाथ का अंगूठा' })}</div><div class="sign" style="margin:0"><div class="s"><div class="line">${L(lang, { en: 'Employee Signature', hi: 'कर्मचारी के हस्ताक्षर' })}<div class="sub">${esc(g.full_name)}</div></div></div></div></div>
    <div class="s"><div style="height:28mm"></div><div class="line" style="border-top:1px solid #111;padding-top:3px;font-weight:700;font-size:10.5px">${L(lang, { en: 'Witness 1', hi: 'गवाह 1' })}<div class="sub">${L(lang, { en: 'Name &amp; signature', hi: 'नाम व हस्ताक्षर' })}</div></div></div>
    <div class="s"><div style="height:28mm"></div><div class="line" style="border-top:1px solid #111;padding-top:3px;font-weight:700;font-size:10.5px">${L(lang, { en: 'Witness 2', hi: 'गवाह 2' })}<div class="sub">${L(lang, { en: 'Name &amp; signature', hi: 'नाम व हस्ताक्षर' })}</div></div></div>
  </div>
  <div class="meta-row" style="margin-top:14px"><span>${L(lang === 'both' ? 'en' : lang, { en: 'Place', hi: 'स्थान' })}: ____________________</span><span>${L(lang === 'both' ? 'en' : lang, { en: 'Date', hi: 'दिनांक' })}: ____ / ____ / ________</span></div>
</section>`;
}

/* ------------------------------------------------------------------ 5. uniform &amp; property receipt */

function uniformDoc(cx: Ctx): string {
  const { lang, c, g } = cx;
  const lines: Tx[] = [
    { en: 'Shirt', hi: 'कमीज़' }, { en: 'Trouser', hi: 'पतलून' }, { en: 'Cap / Beret with badge', hi: 'बैज सहित टोपी / बेरे' },
    { en: 'Shoulder flashes', hi: 'शोल्डर फ्लैश' }, { en: 'Lanyard with whistle', hi: 'सीटी सहित लैनयार्ड' }, { en: 'Belt', hi: 'बेल्ट' },
    { en: 'Black shoes', hi: 'काले जूते' }, { en: 'Black socks', hi: 'काले मोज़े' }, { en: 'Name plate', hi: 'नेम प्लेट' },
    { en: 'Company ID card', hi: 'कंपनी पहचान पत्र' }, { en: 'Torch', hi: 'टॉर्च' }, { en: 'Baton', hi: 'डंडा' },
    { en: 'Jacket / raincoat', hi: 'जैकेट / रेनकोट' }, { en: 'Other: ______________', hi: 'अन्य: ______________' }
  ];
  const head = `<tr><th style="width:6mm">#</th><th>${L(lang, { en: 'Item', hi: 'सामग्री' })}</th><th style="width:14mm">${L(lang, { en: 'Qty', hi: 'संख्या' })}</th><th style="width:20mm">${L(lang, { en: 'Size', hi: 'साइज़' })}</th><th style="width:26mm">${L(lang, { en: 'Issued on', hi: 'दिनांक' })}</th><th style="width:30mm">${L(lang, { en: 'Employee sign', hi: 'कर्मचारी हस्ताक्षर' })}</th></tr>`;
  const rows = lines.map((l, i) => `<tr><td>${i + 1}</td><td>${L(lang === 'both' ? 'en' : lang, l)}</td><td></td><td></td><td></td><td></td></tr>`).join('');

  const undertaking: Tx = {
    en: 'I have received the items listed above in good condition. They remain the property of the Company. I will take care of them, wear the uniform as required, and return all items when I leave the service or when asked. Recovery for lost or damaged items is made only as the law permits and, for uniform charges, only with my written consent.',
    hi: 'मुझे उपरोक्त सामग्री अच्छी स्थिति में प्राप्त हुई है। यह कंपनी की संपत्ति रहेगी। मैं इसकी देखभाल करूँगा/करूँगी, आवश्यकतानुसार वर्दी पहनूँगा/पहनूँगी तथा सेवा छोड़ते समय या माँगे जाने पर सभी सामग्री लौटा दूँगा/दूँगी। खोई या क्षतिग्रस्त सामग्री की वसूली केवल कानून की अनुमति के अनुसार और वर्दी शुल्क के लिए केवल मेरी लिखित सहमति से की जाएगी।'
  };

  return `<section class="doc ${lang}">
  ${letterhead(lang, c, cx.logoSrc)}
  ${title(cx, { en: 'UNIFORM &amp; PROPERTY ISSUE RECEIPT', hi: 'वर्दी एवं सामग्री प्राप्ति रसीद' }, `${L(lang === 'both' ? 'en' : lang, { en: 'Employee UID', hi: 'कर्मचारी UID' })}: <b>${esc(g.id)}</b><br>${L(lang === 'both' ? 'en' : lang, { en: 'Date', hi: 'दिनांक' })}: <b>${esc(cx.issueFmt)}</b>`)}
  <table class="f">
    <tr>${cell(lang, { en: 'Employee name', hi: 'कर्मचारी का नाम' }, esc(g.full_name))}${cell(lang, { en: 'Designation', hi: 'पद' }, esc(cx.designation))}</tr>
    <tr>${cell(lang, { en: 'Posting / client unit', hi: 'तैनाती / क्लाइंट यूनिट' }, esc(g.assigned_unit || ''))}${cell(lang, { en: 'Date of joining', hi: 'कार्यग्रहण तिथि' }, esc(fmtDate(g.date_of_joining)))}</tr>
  </table>
  <table class="items">${head}${rows}</table>
  <div class="decl">${P(lang, undertaking)}</div>
  ${signBlock(cx, { en: 'Employee Signature', hi: 'कर्मचारी के हस्ताक्षर' }, { en: 'Issued by (Store / Supervisor)', hi: 'जारीकर्ता (स्टोर / सुपरवाइज़र)' }, false)}

  <div class="sec" style="margin-top:20px">${L(lang, { en: 'Return record (at leaving the service)', hi: 'वापसी अभिलेख (सेवा छोड़ते समय)' })}</div>
  <table class="f">
    <tr>${cell(lang, { en: 'Date of leaving', hi: 'सेवा छोड़ने की तिथि' }, '')}${cell(lang, { en: 'Items returned', hi: 'लौटाई गई सामग्री' }, choice(lang === 'both' ? 'hi' : lang, [{ en: 'All', hi: 'सभी' }, { en: 'Partly', hi: 'आंशिक' }]))}</tr>
    <tr>${cell(lang, { en: 'Items not returned / damaged', hi: 'न लौटाई गई / क्षतिग्रस्त सामग्री' }, '', 3)}</tr>
    <tr>${cell(lang, { en: 'Recovery (only as the law permits, with written consent)', hi: 'वसूली (केवल कानून की अनुमति से, लिखित सहमति सहित)' }, '', 3)}</tr>
    <tr>${cell(lang, { en: 'Received by', hi: 'प्राप्तकर्ता' }, '')}${cell(lang, { en: 'Date', hi: 'दिनांक' }, '')}</tr>
  </table>
</section>`;
}

/* ------------------------------------------------------------------ assemble */

const HI_DESIGNATION: Record<string, string> = {
  SECURITY_GUARD: 'सिक्योरिटी गार्ड',
  GUNMAN: 'गनमैन (सशस्त्र गार्ड)',
  BOUNCER: 'बाउंसर',
  PSO: 'निजी सुरक्षा अधिकारी (PSO)',
  SUPERVISOR: 'सुपरवाइज़र',
  HOUSEKEEPING: 'हाउसकीपिंग कर्मचारी',
  HOUSEKEEPING_SUPERVISOR: 'हाउसकीपिंग सुपरवाइज़र'
};

export const designationText = (g: GuardProfile, lang: DocLang): string => {
  const en = roleText(g);
  if (g.role === 'OTHER') return en; // the typed designation is used as written
  const hi = HI_DESIGNATION[g.role] || en;
  return lang === 'en' ? en : lang === 'hi' ? hi : `${hi} (${en})`;
};

export const DOC_ORDER: DocKey[] = ['registration', 'appointment', 'terms', 'undertaking', 'uniform'];

export function buildEmployeePackHtml(o: EmployeePackOptions): string {
  const lang = o.lang;
  const c = o.company || DEFAULT_COMPANY;
  const g = o.guard;
  const issue = o.issueDate || todayIso();
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const logoSrc = /^https?:|^data:/i.test(c.logo) ? c.logo : `${origin}${c.logo.startsWith('/') ? '' : '/'}${c.logo}`;

  const cx: Ctx = {
    lang,
    c,
    g,
    logoSrc,
    photoSrc: o.photoSrc || '',
    issue,
    issueFmt: fmtDate(issue),
    designation: designationText(g, lang),
    refSuffix: g.id,
    signatory: c.director ? `${c.director} (${lang === 'hi' ? 'निदेशक' : 'Director'})` : '',
    senior: g.role === 'GUNMAN' || g.role === 'SUPERVISOR' || g.role === 'HOUSEKEEPING_SUPERVISOR'
  };

  const builders: Record<DocKey, () => string> = {
    registration: () => registrationDoc(cx, o),
    appointment: () => appointmentDoc(cx),
    terms: () => termsDoc(cx),
    undertaking: () => undertakingDoc(cx),
    uniform: () => uniformDoc(cx)
  };

  const body = DOC_ORDER.filter((k) => o.docs.includes(k))
    .map((k) => builders[k]())
    .join('\n');

  return `<!doctype html>
<html lang="${lang === 'hi' ? 'hi' : 'en'}"><head><meta charset="utf-8">
<title>Employee documents - ${esc(g.id)} - ${esc(g.full_name)}</title>
<style>${CSS}</style></head>
<body>${body}</body></html>`;
}
