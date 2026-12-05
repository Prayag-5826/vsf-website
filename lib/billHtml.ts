import {
  amountInWords,
  billMonthLabel,
  calculateBill,
  formatBillAmount,
  formatBillDate
} from './invoice';
import {
  adjKind,
  fmtDuty,
  isHourLine,
  lineDuties,
  lineHours,
  shiftOf,
  toCalcItems,
  type BillAdj,
  type BillLine
} from './billHours';
import { buildUpiQrSvg } from './upiQr';

export interface BillBank {
  accountHolder: string;
  accountNumber: string;
  bankName: string;
  ifsc: string;
  branch: string;
  upi: string;
}

export interface BillCompany {
  name: string;
  pan: string;
  address: string;
  email: string;
  phone?: string;
  tagline?: string;
  logoUrl?: string;
  sealUrl?: string;
  qrUrl?: string;
  bank?: BillBank;
}

export interface BillDocument {
  billNo: string;
  billDate: string;
  billMonth: string;
  clientName: string;
  clientAddress: string;
  items: BillLine[];
  adjustments: BillAdj[];
  notes?: string;
}

export const DEFAULT_BANK: BillBank = {
  accountHolder: 'Anil Dhariwal',
  accountNumber: '45308930320',
  bankName: 'State Bank of India',
  ifsc: 'SBIN0061537',
  branch: 'Silicon City, Indore',
  upi: '9826259020-8@ybl'
};

const esc = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)
  );

const MIN_BODY_HEIGHT_MM = 46;
const ROW_HEIGHT_MM = 8;

const NAVY = '#001B44';
const GOLD = '#DFA82A';
const GOLD_BRIGHT = '#FFC000';
const ICON_BLUE = '#2F5597';

const CSS = `
  @page { size: A4 portrait; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { background: #fff; }
  body {
    font-family: Calibri, Carlito, "Segoe UI", Arial, sans-serif;
    font-size: 12px;
    color: #000;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  table { border-collapse: collapse; width: 100%; }

  .page {
    width: 210mm;
    min-height: 296mm;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    background: #fff;
  }
  .content { flex: 1; padding: 0 9mm; }

  /* ---------- top band ---------- */
  .top-band { display: block; width: 100%; height: 13mm; }

  /* ---------- header ---------- */
  .head { display: flex; align-items: stretch; gap: 0; margin-top: -4mm; }
  .head .logo-wrap { width: 36mm; display: flex; align-items: center; justify-content: center; padding-right: 3mm; }
  .head .logo { max-width: 34mm; max-height: 34mm; object-fit: contain; }
  .head .divider { width: 1px; background: ${NAVY}; margin: 2mm 4mm 2mm 0; }
  .head .info { flex: 1; min-width: 0; }
  .co-name {
    font-size: 27px;
    line-height: 1.12;
    font-weight: 800;
    color: ${NAVY};
    text-transform: uppercase;
    letter-spacing: 0.2px;
  }
  .tagline {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    margin: 6px 0 5px; width: 78%;
    color: ${GOLD_BRIGHT}; font-weight: 800; font-size: 11px; letter-spacing: 0.3px; text-transform: uppercase;
  }
  .tagline::before, .tagline::after { content: ""; flex: 1; height: 1.5px; background: ${GOLD_BRIGHT}; }
  .co-line { display: flex; align-items: center; gap: 8px; font-size: 11px; font-weight: 700; line-height: 1.5; }
  .co-line svg { width: 14px; height: 14px; flex: none; }

  /* ---------- SERVICE INVOICE pill ---------- */
  .title-row { display: flex; align-items: center; margin: 3mm 0 4mm; }
  .title-row .rule { flex: 1; height: 1.5px; background: ${GOLD_BRIGHT}; position: relative; }
  .title-row .rule.l::after, .title-row .rule.r::before {
    content: ""; position: absolute; top: -3px; width: 7px; height: 7px; border-radius: 50%; background: ${GOLD_BRIGHT};
  }
  .title-row .rule.l::after { right: 0; }
  .title-row .rule.r::before { left: 0; }
  .title-row .pill {
    background: ${NAVY}; color: #fff; font-size: 16px; font-weight: 800; letter-spacing: 0.3px;
    padding: 4px 20px; margin: 0 6px;
    clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 10px 100%, 0 50%);
    text-transform: uppercase; white-space: nowrap;
  }

  /* ---------- labelled boxes (tab + body) ---------- */
  .tab {
    display: inline-block; background: ${NAVY}; color: #fff; font-weight: 800; font-size: 12px;
    padding: 3px 26px 3px 8px; text-transform: uppercase; letter-spacing: 0.2px;
    clip-path: polygon(0 0, 100% 0, calc(100% - 12px) 100%, 0 100%);
  }
  .tab.mixed { text-transform: none; font-size: 13px; }
  .box { border: 1px solid ${NAVY}; }
  .box.round { border-radius: 0 12px 12px 12px; }

  .meta-row { display: flex; justify-content: space-between; gap: 10mm; }
  .meta-col { width: 47%; }
  .meta-col.right { width: 41%; }
  .meta-box { min-height: 22mm; padding: 6px 8px; }
  .meta-box table td { padding: 3px 0; vertical-align: top; font-size: 12px; }
  .meta-box td.lbl { font-weight: 800; width: 28mm; white-space: nowrap; }
  .meta-box td.val { text-align: center; font-weight: 700; font-size: 12.5px; }
  .meta-box.client td.val { text-align: left; padding-left: 10px; }
  .meta-box.client td.val.name { font-weight: 800; font-size: 13px; }
  .meta-box.client td.val.addr { font-weight: 400; white-space: pre-line; }

  /* ---------- items table ---------- */
  .items-wrap { margin-top: 4mm; border: 1px solid ${NAVY}; }
  .items th {
    background: ${NAVY}; color: #fff; font-weight: 800; font-size: 11px; padding: 6px 4px; text-align: center;
  }
  .items th, .items td { border-left: 1px solid ${NAVY}; }
  .items th:first-child, .items td:first-child { border-left: 0; }
  .items td { padding: 0 6px; height: ${ROW_HEIGHT_MM}mm; vertical-align: middle; text-align: center; font-size: 11.5px; }
  .items td.desc { text-align: left; font-weight: 700; padding-left: 10px; white-space: normal; }
  .items td .sub { display: block; font-size: 9px; font-weight: 400; color: #444; line-height: 1.15; }
  .items td.amt { text-align: right; padding-right: 10px; }
  .items tr.filler td { padding: 0; }
  .items tr.total td { height: 8mm; border-top: 1px solid ${NAVY}; font-weight: 700; }
  .items tr.total td.lbl { background: ${NAVY}; color: #fff; font-weight: 800; font-size: 12.5px; text-align: center; }
  .items tr.total td.blank { border-left: 0; }
  .items tr.total td.amt { text-align: right; padding-right: 10px; font-weight: 800; }

  /* ---------- compliance + summary ---------- */
  .calc-row { display: flex; justify-content: space-between; gap: 10mm; margin-top: 5mm; align-items: flex-start; }
  .comp { width: 46%; }
  .comp .box { min-height: 18mm; }
  .comp th { font-size: 11px; font-weight: 800; padding: 4px 6px; text-align: center; border-bottom: 1px solid #cbd5e1; }
  .comp td { font-size: 11px; padding: 5px 6px; text-align: center; }
  .comp td.type { font-weight: 800; }
  .comp td.amt { text-align: right; padding-right: 10px; }

  /* separate Notes block (no longer printed inside the Compliance box) */
  .notes-block { margin-top: 4mm; }
  .notes-block .notes-box {
    padding: 6px 8px;
    font-size: 11px;
    font-weight: 800;
    color: #000;
    white-space: pre-wrap;
    line-height: 1.35;
    min-height: 14mm;
  }

  .summary { width: 47%; border: 1px solid ${NAVY}; }
  .summary .s-head td { background: ${NAVY}; color: #fff; font-weight: 800; font-size: 12.5px; padding: 4px 6px; }
  .summary td { font-size: 13px; padding: 4px 6px; height: 7.5mm; }
  .summary td.amt { text-align: right; width: 34%; padding-right: 10px; }
  .summary tr.ded td { color: #b00020; }
  .summary tr.grand td { background: ${NAVY}; color: #fff; font-weight: 800; font-size: 14.5px; height: 9mm; }
  .summary tr.grand td.amt { background: ${GOLD_BRIGHT}; color: #000; }

  /* ---------- amount in words ---------- */
  .words-wrap { margin-top: 5mm; }
  .words-box {
    border: 1.5px solid ${GOLD_BRIGHT}; margin-top: -1px; min-height: 11mm; padding: 6px 10px;
    font-size: 12px; font-weight: 700; display: flex; align-items: center;
  }

  /* ---------- payment / QR / signature ---------- */
  .pay-row { display: flex; justify-content: space-between; gap: 5mm; margin-top: 5mm; align-items: stretch; }
  .pay { width: 37%; display: flex; flex-direction: column; }
  .pay .box { flex: 1; padding: 3px 6px 4px; }
  .pay td { font-size: 10.5px; padding: 2.2px 0; vertical-align: top; }
  .pay td.k { width: 36mm; white-space: nowrap; }
  .pay td.v { font-weight: 400; }
  .qr { width: 28%; display: flex; flex-direction: column; align-items: center; }
  .qr .tab { align-self: stretch; text-align: center; clip-path: none; padding: 3px 8px; font-size: 12px; }
  .qr .box { flex: 1; width: 100%; border-width: 1.5px; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 4px; min-height: 36mm; }
  .qr img { max-width: 100%; max-height: 30mm; object-fit: contain; }
  .qr .qr-svg { width: 31mm; height: 31mm; max-width: 100%; }
  .qr .qr-svg svg { display: block; width: 100%; height: 100%; }
  .qr-amt { font-size: 9.5px; font-weight: 800; color: ${NAVY}; margin-top: 2px; }
  .sign { width: 29%; border: 1px solid ${NAVY}; border-radius: 12px; padding: 6px 8px 6px; display: flex; flex-direction: column; text-align: center; }
  .sign .for { font-size: 11px; font-weight: 800; color: ${NAVY}; text-align: left; text-transform: none; line-height: 1.3; }
  .sign .seal { flex: 1; min-height: 16mm; display: flex; align-items: center; justify-content: center; }
  .sign .seal img { max-height: 22mm; max-width: 100%; object-fit: contain; }
  .sign .line { border-top: 1px solid ${NAVY}; width: 78%; margin: 0 auto; padding-top: 3px; font-size: 11px; font-weight: 800; color: ${NAVY}; }

  /* ---------- footer ---------- */
  .foot { margin-top: 4mm; page-break-inside: avoid; }
  .foot .stripe { height: 1.4mm; background: ${GOLD}; margin: 0 9mm 0.8mm; }
  .foot .bar { background: ${NAVY}; height: 13mm; display: flex; align-items: center; justify-content: center; margin: 0 9mm 5mm; }
  .foot .thanks {
    background: ${GOLD}; color: ${NAVY}; font-weight: 800; font-size: 10.5px; padding: 4px 22px;
    clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 100%, 0 100%);
    text-transform: uppercase; white-space: nowrap;
  }

  tr, .box, .sign { page-break-inside: avoid; }
`;

const ICON_PIN = `<svg viewBox="0 0 24 24" fill="${ICON_BLUE}"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/></svg>`;
const ICON_PHONE = `<svg viewBox="0 0 24 24" fill="${ICON_BLUE}"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.6a1 1 0 0 1-.25 1z"/></svg>`;
const ICON_MAIL = `<svg viewBox="0 0 24 24" fill="${ICON_BLUE}"><path d="M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm9 8L4 7.5V8l8 5.2L20 8v-.5L12 13z"/></svg>`;
const ICON_ID = `<svg viewBox="0 0 24 24" fill="none" stroke="${ICON_BLUE}" stroke-width="1.8"><rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16c.5-1.8 1.7-2.5 3-2.5s2.5.7 3 2.5M14 10h5M14 14h5"/></svg>`;

const TOP_BAND = `
  <svg class="top-band" viewBox="0 0 210 13" preserveAspectRatio="none" aria-hidden="true">
    <path d="M0 0 H210 V12 C196 8 184 3.5 168 3 L0 3 Z" fill="${NAVY}"/>
    <path d="M176 0.6 C190 1.6 202 5 210 9.5" fill="none" stroke="${GOLD}" stroke-width="0.9"/>
  </svg>`;

export const buildBillHtml = (
  doc: BillDocument,
  company: BillCompany,
  opts: { autoPrint?: boolean } = {}
): string => {
  // Hourly lines are billed as Total Hours x Hourly Rate; duties (hours / shift) are shown separately.
  const totals = calculateBill(toCalcItems(doc.items), doc.adjustments);
  const monthLabel = billMonthLabel(doc.billMonth);
  const heading = `SERVICE INVOICE ${monthLabel}`.trim();
  const bank = company.bank ?? DEFAULT_BANK;

  // Dynamic UPI QR: generated locally (offline, vector) for the exact bill amount & saved UPI ID.
  const upiId = (bank.upi || '').trim();
  const payableAmount = Number(totals.grandTotal) || 0;
  const noteRef = doc.billNo ? `Invoice ${doc.billNo}` : `Service ${monthLabel}`;
  const upiQrSvg = buildUpiQrSvg({
    upiId,
    payeeName: bank.accountHolder || company.name,
    amount: payableAmount,
    note: noteRef
  });
  // Fallback to an uploaded static QR image only if the UPI ID is missing/invalid
  const staticQrUrl = !upiQrSvg && company.qrUrl ? company.qrUrl : '';

  const merged = totals.items.map((calc, i) => ({ calc, src: doc.items[i] as BillLine | undefined }));
  const visible = merged.filter(({ calc }) => calc.description.trim() || calc.totalDays || calc.rate);
  const anyHourly = visible.some(({ src }) => isHourLine(src));
  const dutiesOf = (calc: any, src?: BillLine): number => (src ? lineDuties(src) : Number(calc.totalDays) || 0);
  const totalDuties = visible.reduce((sum, { calc, src }) => sum + dutiesOf(calc, src), 0);

  const rows = visible
    .map(({ calc, src }, i) => {
      const hourly = Boolean(src && isHourLine(src));
      const daysCell =
        hourly && src
          ? `${esc(fmtDuty(lineDuties(src)))}<span class="sub">${esc(fmtDuty(lineHours(src)))} hrs ÷ ${shiftOf(src)}</span>`
          : esc(formatBillAmount(calc.totalDays));
      const rateCell = hourly
        ? `${esc(formatBillAmount(calc.rate))}<span class="sub">per hour</span>`
        : esc(formatBillAmount(calc.rate));
      return `
      <tr>
        <td>${i + 1}</td>
        <td class="desc">${esc(calc.description)}</td>
        <td>${daysCell}</td>
        <td>${esc(calc.qty)}</td>
        <td>${rateCell}</td>
        <td class="amt">${esc(formatBillAmount(calc.amount))}</td>
      </tr>`;
    })
    .join('');

  const fillerMm = Math.max(0, MIN_BODY_HEIGHT_MM - visible.length * ROW_HEIGHT_MM);

  const colgroup = `
    <colgroup>
      <col style="width:8%">
      <col style="width:36%">
      <col style="width:14%">
      <col style="width:10%">
      <col style="width:14%">
      <col style="width:18%">
    </colgroup>`;

  const adjustments = doc.adjustments.filter((a) => a.label.trim() || a.amount);
  const statutory = adjustments.filter((a) => ['PF', 'ESIC'].includes(adjKind(a)));
  const additions = adjustments.filter((a) => adjKind(a) === 'ADDITION');
  const deductions = adjustments.filter((a) => adjKind(a) === 'DEDUCTION');
  const notesText = (doc.notes || '').trim();

  const complianceRows = statutory
    .map(
      (a) => `
      <tr>
        <td class="type">${esc(a.label)}</td>
        <td class="amt">${esc(formatBillAmount(a.amount))}</td>
      </tr>`
    )
    .join('');

  const summaryRows = [...statutory, ...additions]
    .map(
      (a) => `
      <tr>
        <td>${esc(a.label)}</td>
        <td class="amt">${esc(formatBillAmount(a.amount))}</td>
      </tr>`
    )
    .join('');

  const deductionRows = deductions
    .map(
      (a) => `
      <tr class="ded">
        <td>Less: ${esc(a.label || 'Deduction')}</td>
        <td class="amt">- ${esc(formatBillAmount(Math.abs(Number(a.amount) || 0)))}</td>
      </tr>`
    )
    .join('');

  const bankRow = (k: string, v: string) =>
    `<tr><td class="k">${esc(k)}</td><td class="v">: ${esc(v)}</td></tr>`;

  const tagline = (company.tagline ?? 'Protection & Security').trim();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${esc(heading)} - ${esc(doc.clientName)}</title>
  <style>${CSS}</style>
</head>
<body>
  <div class="page">
    ${TOP_BAND}
    <div class="content">

      <!-- Header -->
      <div class="head">
        <div class="logo-wrap">
          ${company.logoUrl ? `<img class="logo" src="${esc(company.logoUrl)}" alt="">` : ''}
        </div>
        <div class="divider"></div>
        <div class="info">
          <div class="co-name">${esc(company.name)}</div>
          ${tagline ? `<div class="tagline">${esc(tagline)}</div>` : ''}
          <div class="co-line">${ICON_PIN}<span>${esc(company.address)}</span></div>
          ${company.phone ? `<div class="co-line">${ICON_PHONE}<span>${esc(company.phone)}</span></div>` : ''}
          <div class="co-line">${ICON_MAIL}<span>${esc(company.email)}</span></div>
          <div class="co-line">${ICON_ID}<span>PAN No.: ${esc(company.pan)}</span></div>
        </div>
      </div>

      <!-- SERVICE INVOICE -->
      <div class="title-row">
        <div class="rule l"></div>
        <div class="pill">Service Invoice</div>
        <div class="rule r"></div>
      </div>

      <!-- Bill to / Invoice details -->
      <div class="meta-row">
        <div class="meta-col">
          <div class="tab">Bill To</div>
          <div class="box meta-box client">
            <table>
              <tr>
                <td class="lbl">Client Name</td>
                <td class="val name">${esc(doc.clientName)}</td>
              </tr>
              <tr>
                <td class="lbl">Address</td>
                <td class="val addr">${esc(doc.clientAddress)}</td>
              </tr>
            </table>
          </div>
        </div>
        <div class="meta-col right">
          <div class="tab">Invoice Details</div>
          <div class="box round meta-box">
            <table>
              <tr><td class="lbl">Invoice No.</td><td class="val">${esc(doc.billNo)}</td></tr>
              <tr><td class="lbl">Invoice Date.</td><td class="val">${esc(formatBillDate(doc.billDate))}</td></tr>
              <tr><td class="lbl">Service Month</td><td class="val">${esc(monthLabel)}</td></tr>
            </table>
          </div>
        </div>
      </div>

      <!-- Items -->
      <div class="items-wrap">
        <table class="items">
          ${colgroup}
          <thead>
            <tr>
              <th>S.No.</th>
              <th>Description</th>
              <th>Total Duties</th>
              <th>Qty</th>
              <th>${anyHourly ? 'Rate (Day / Hr)' : 'Per day Rate'}</th>
              <th>Amount (₹)</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr class="filler"><td style="height:${fillerMm}mm"></td><td></td><td></td><td></td><td></td><td></td></tr>
            <tr class="total">
              <td class="blank"></td>
              <td class="blank"></td>
              <td>${esc(anyHourly ? fmtDuty(totalDuties) : formatBillAmount(totals.totalDays))}</td>
              <td class="lbl" colspan="2">TOTAL BASIC AMOUNT (₹)</td>
              <td class="amt">${esc(formatBillAmount(totals.totalValue))}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Compliance charges + Bold Notes + Summary -->
      <div class="calc-row">
        <div class="comp">
          ${
            complianceRows
              ? `<div class="tab mixed">Compliance/Statutory Charges</div>
          <div class="box">
            <table>
              <thead>
                <tr><th>Compliance Type</th><th>Amount</th></tr>
              </thead>
              <tbody>${complianceRows}</tbody>
            </table>
          </div>`
              : ''
          }
          ${
            notesText
              ? `<div class="notes-block">
            <div class="tab mixed">Notes</div>
            <div class="box notes-box">${esc(notesText)}</div>
          </div>`
              : ''
          }
        </div>

        <table class="summary">
          <tr class="s-head"><td>SUMMARY</td><td class="amt">AMOUNT (₹)</td></tr>
          <tr><td>Total Basic Amount</td><td class="amt">${esc(formatBillAmount(totals.totalValue))}</td></tr>
          ${summaryRows}
          ${deductionRows}
          <tr class="grand"><td>GRAND TOTAL (₹)</td><td class="amt">${esc(formatBillAmount(totals.grandTotal))}</td></tr>
        </table>
      </div>

      <!-- Amount in words -->
      <div class="words-wrap">
        <div class="tab">Amount In Words</div>
        <div class="words-box">${esc(amountInWords(totals.grandTotal))}</div>
      </div>

      <!-- Payment details / Dynamic QR / Signature -->
      <div class="pay-row">
        <div class="pay">
          <div class="tab mixed">Payment Details</div>
          <div class="box">
            <table>
              ${bankRow('Account Holder Name', bank.accountHolder)}
              ${bankRow('Account Number', bank.accountNumber)}
              ${bankRow('Bank Name', bank.bankName)}
              ${bankRow('IFSC Code', bank.ifsc)}
              ${bankRow('Branch', bank.branch)}
              ${bankRow('UPI ID', bank.upi)}
            </table>
          </div>
        </div>

        <div class="qr">
          <div class="tab mixed">Scan &amp; Pay</div>
          <div class="box">
            ${upiQrSvg ? `<div class="qr-svg">${upiQrSvg}</div>` : staticQrUrl ? `<img src="${esc(staticQrUrl)}" alt="UPI QR">` : ''}
            ${payableAmount > 0 ? `<div class="qr-amt">₹${esc(formatBillAmount(payableAmount))}</div>` : ''}
          </div>
        </div>

        <div class="sign">
          <div class="for">For ${esc(company.name)}</div>
          <div class="seal">
            ${company.sealUrl ? `<img src="${esc(company.sealUrl)}" alt="Official Stamp">` : ''}
          </div>
          <div class="line">Authorized Signatory</div>
        </div>
      </div>
    </div>

    <!-- Footer -->
    <div class="foot">
      <div class="stripe"></div>
      <div class="bar"><div class="thanks">Thank you for your business!</div></div>
    </div>
  </div>
  ${opts.autoPrint ? '<script>window.onload=function(){window.print();};</script>' : ''}
</body>
</html>`;
};
