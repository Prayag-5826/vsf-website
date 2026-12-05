'use client';

import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  Trash2,
  Printer,
  Save,
  FilePlus2,
  Loader2,
  CheckCircle2,
  Ban,
  Sparkles,
  Edit3
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';
import { buildBillHtml, DEFAULT_BANK, type BillCompany, type BillDocument } from '@/lib/billHtml';
import {
  billMonthLabel,
  calculateBill,
  daysInBillMonth,
  formatBillAmount,
  perDayFromMonthly
} from '@/lib/invoice';
import {
  ESIC_PERCENT,
  PF_PERCENT,
  adjKind,
  dayRateOf,
  fmtDuty,
  fromSavedItem,
  isHourLine,
  lineDuties,
  normalizeRateCard,
  parseHours,
  rateCardToLines,
  round2,
  round4,
  shiftOf,
  splitAdjustments,
  sumDuties,
  toCalcItems,
  toSavedItems,
  withDuties,
  type AdjKind,
  type BillAdj,
  type ClientBillingCompliance,
  type BillLine,
  type RateType
} from '@/lib/billHours';

interface ClientOption {
  id: string;
  company_name: string;
  billing_address: string | null;
  gst_number: string | null;
  status?: string;
  billing_rates?: any[] | null;
  billing_compliance?: ClientBillingCompliance | null;
  billing_notes?: string | null;
}

interface ProposalRow {
  id: string;
  client_name: string;
  client_address: string | null;
  status: string | null;
  service_items: any[] | null;
}

interface BillRow {
  id: string;
  bill_no: string;
  bill_month: string;
  bill_date: string;
  client_name: string;
  client_address: string | null;
  items: BillLine[];
  adjustments: BillAdj[];
  grand_total: number;
  status: 'ISSUED' | 'PAID' | 'CANCELLED';
  proposal_id: string | null;
  notes?: string | null;
}

const localISO = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);

const DEFAULT_COMPANY: BillCompany = {
  name: 'Vidhya Security Force & Housekeeping Services',
  pan: 'AQRPD0652Q',
  address: '012 Ews Apartment A Block Treasure Town Indore',
  email: 'vidhyasecurity@gmail.com',
  phone: '9826259020',
  logoUrl: '/assets/img/logo/logo.png',
  bank: DEFAULT_BANK
};

const emptyItem = (): BillLine => ({
  description: 'Security Guard 12 Hours',
  totalDays: 30,
  qty: 1,
  rate: 0,
  rateType: 'DAY',
  shiftHours: 12,
  hoursInput: ''
});

const inputStyle =
  'w-full h-10 px-3 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-700/20 transition';

const printBillDocument = (html: string) => {
  const printWin = window.open('', '_blank', 'width=900,height=800,menubar=no,toolbar=no,status=no,titlebar=no');
  if (printWin) {
    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    printWin.focus();
    setTimeout(() => {
      printWin.print();
    }, 400);
  } else {
    window.print();
  }
};

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

function BillingContent() {
  const searchParams = useSearchParams();
  const supabase = useMemo(() => getSupabase(), []);

  const [company, setCompany] = useState<BillCompany>(DEFAULT_COMPANY);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [proposals, setProposals] = useState<ProposalRow[]>([]);
  const [bills, setBills] = useState<BillRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  // Bill Form Fields
  const [selectedClientId, setSelectedClientId] = useState('');
  const [editingBillId, setEditingBillId] = useState<string | null>(null);
  const [isEditingExisting, setIsEditingExisting] = useState(false);
  const [billMonth, setBillMonth] = useState(localISO().slice(0, 7));
  const [billDate, setBillDate] = useState(localISO());
  const [clientName, setClientName] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [proposalId, setProposalId] = useState('');
  const [items, setItems] = useState<BillLine[]>([emptyItem()]);
  const [adjustments, setAdjustments] = useState<BillAdj[]>([]);
  const [notes, setNotes] = useState('');
  // Compliance / statutory charges (added on the Total Basic Amount)
  const [pfOn, setPfOn] = useState(false);
  const [pfPct, setPfPct] = useState<number>(PF_PERCENT);
  const [esicOn, setEsicOn] = useState(false);
  const [esicPct, setEsicPct] = useState<number>(ESIC_PERCENT);
  const [issuedNo, setIssuedNo] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    const [settingsRes, clientsRes, proposalsRes, billsRes] = await Promise.all([
      supabase
        .from('settings')
        .select(
          'company_name,pan_number,address,email,contact_no,phone,logo,seal_image,bank_holder_name,bank_account_no,bank_name,bank_ifsc,bank_branch,bank_upi'
        )
        .eq('id', 1)
        .maybeSingle(),
      supabase.from('clients').select('id,company_name,billing_address,gst_number,status,billing_rates,billing_compliance,billing_notes').order('company_name', { ascending: true }),
      supabase
        .from('proposals')
        .select('id,client_name,client_address,status,service_items')
        .order('created_at', { ascending: false })
        .limit(60),
      supabase.from('bills').select('*').order('created_at', { ascending: false }).limit(40)
    ]);

    const s: any = settingsRes.data;
    if (s) {
      setCompany((prev) => ({
        ...prev,
        name: s.company_name || prev.name,
        pan: s.pan_number || prev.pan,
        address: s.address || prev.address,
        email: s.email || prev.email,
        phone: s.contact_no || s.phone || prev.phone,
        logoUrl: s.logo || prev.logoUrl,
        sealUrl: s.seal_image || undefined,
        bank: {
          accountHolder: s.bank_holder_name || DEFAULT_BANK.accountHolder,
          accountNumber: s.bank_account_no || DEFAULT_BANK.accountNumber,
          bankName: s.bank_name || DEFAULT_BANK.bankName,
          ifsc: s.bank_ifsc || DEFAULT_BANK.ifsc,
          branch: s.bank_branch || DEFAULT_BANK.branch,
          upi: s.bank_upi || DEFAULT_BANK.upi
        }
      }));
    }
    setClients((clientsRes.data as ClientOption[]) || []);
    setProposals((proposalsRes.data as ProposalRow[]) || []);
    setBills((billsRes.data as BillRow[]) || []);
    if (billsRes.error) setMessage({ kind: 'error', text: `Could not load bills: ${billsRes.error.message}` });
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    load();
  }, [load]);

  // Handle incoming Query Params from Attendance Muster ("Generate Bill from Muster")
  useEffect(() => {
    const qClientId = searchParams.get('clientId');
    const qClientName = searchParams.get('clientName');
    const qMonth = searchParams.get('month');
    const qDuties = searchParams.get('duties');
    const qOt = searchParams.get('ot');
    const qShift = searchParams.get('shift') || '12';
    const qGuards = searchParams.get('guardsCount') || '1';

    if (qClientId && qClientName && qMonth) {
      setSelectedClientId(qClientId);
      setClientName(qClientName);
      setBillMonth(qMonth);

      const hit = clients.find((c) => c.id === qClientId || c.company_name.toLowerCase() === qClientName.toLowerCase());
      if (hit) {
        let addr = hit.billing_address || '';
        if (hit.gst_number) {
          addr = addr ? `${addr} (GSTIN: ${hit.gst_number})` : `GSTIN: ${hit.gst_number}`;
        }
        setClientAddress(addr);
      }

      const totalDutiesNum = Number(qDuties) || 0;
      const otHoursNum = Number(qOt) || 0;
      const staffQty = Number(qGuards) || 1;

      supabase
        .from('bills')
        .select('items')
        .ilike('client_name', qClientName.trim())
        .order('bill_date', { ascending: false })
        .limit(1)
        .maybeSingle()
        .then(({ data: prevBill }) => {
          // the client's saved rate card wins over the previous bill
          const card = normalizeRateCard(hit?.billing_rates);
          if (hit && card.length > 0) {
            const lines = rateCardToLines(card, daysInBillMonth(qMonth));
            lines[0] = withDuties({ ...lines[0], qty: staffQty }, totalDutiesNum);
            setItems(lines);
            applyClientBillingDefaults(hit);
            if (otHoursNum > 0) {
              const otRate = Math.round(dayRateOf(lines[0]) / (Number(qShift) || 12));
              setAdjustments([
                { label: `Approved Overtime (${otHoursNum} hrs @ ₹${otRate}/hr)`, amount: otHoursNum * otRate, kind: 'ADDITION' }
              ]);
            }
            setSyncNotice(
              `Imported muster data: ${totalDutiesNum} duties${otHoursNum ? ` + ${otHoursNum} OT hrs` : ''}. Client rate card applied.`
            );
            return;
          }

          let unitRate = 516;
          let description = `Security Guard (${qShift} Hours Shift)`;

          if (prevBill && Array.isArray(prevBill.items) && prevBill.items.length > 0) {
            unitRate = Number(prevBill.items[0].rate) || 516;
            description = prevBill.items[0].description || description;
          }

          setItems([
            {
              description,
              qty: staffQty,
              totalDays: totalDutiesNum,
              rate: unitRate
            }
          ]);

          if (otHoursNum > 0) {
            const shiftHrs = Number(qShift) || 12;
            const otRate = Math.round(unitRate / shiftHrs);
            setAdjustments([
              {
                label: `Approved Overtime (${otHoursNum} hrs @ ₹${otRate}/hr)`,
                amount: otHoursNum * otRate
              }
            ]);
          } else {
            setAdjustments([]);
          }

          setSyncNotice(
            `Imported muster data: ${totalDutiesNum} duties${otHoursNum ? ` + ${otHoursNum} OT hrs` : ''}. Rates applied.`
          );
        });
    }
  }, [searchParams, clients, supabase]);

  const calcItems = useMemo(() => toCalcItems(items), [items]);
  const baseAmount = useMemo(() => calculateBill(calcItems, []).totalValue, [calcItems]);
  const statutoryAdjs: BillAdj[] = useMemo(() => {
    const list: BillAdj[] = [];
    if (pfOn && pfPct > 0)
      list.push({ label: `Provident Fund (EPF) @ ${pfPct}%`, amount: round2((baseAmount * pfPct) / 100), kind: 'PF', percent: pfPct });
    if (esicOn && esicPct > 0)
      list.push({ label: `ESIC @ ${esicPct}%`, amount: round2((baseAmount * esicPct) / 100), kind: 'ESIC', percent: esicPct });
    return list;
  }, [pfOn, pfPct, esicOn, esicPct, baseAmount]);
  // Statutory rows first, then the manual additions / deductions
  const allAdjustments = useMemo(() => [...statutoryAdjs, ...adjustments], [statutoryAdjs, adjustments]);

  const doc: BillDocument = useMemo(
    () => ({ billNo: issuedNo, billDate, billMonth, clientName, clientAddress, items, adjustments: allAdjustments, notes }),
    [issuedNo, billDate, billMonth, clientName, clientAddress, items, allAdjustments, notes]
  );
  const totals = useMemo(() => calculateBill(calcItems, allAdjustments), [calcItems, allAdjustments]);
  const totalDuties = useMemo(() => sumDuties(items), [items]);
  const html = useMemo(() => buildBillHtml(doc, company), [doc, company]);
  const addTotal = useMemo(
    () => round2(allAdjustments.filter((a) => adjKind(a) === 'ADDITION').reduce((n, a) => n + (Number(a.amount) || 0), 0)),
    [allAdjustments]
  );
  const dedTotal = useMemo(
    () => round2(allAdjustments.filter((a) => adjKind(a) === 'DEDUCTION').reduce((n, a) => n + Math.abs(Number(a.amount) || 0), 0)),
    [allAdjustments]
  );
  const statutoryTotal = useMemo(() => round2(statutoryAdjs.reduce((n, a) => n + a.amount, 0)), [statutoryAdjs]);

  const locked = Boolean(issuedNo) && !isEditingExisting;

  /** PF / ESIC choices + default note saved on the client; manual adjustments start clean. */
  const applyClientBillingDefaults = useCallback((c: ClientOption) => {
    const cc = c.billing_compliance;
    setPfOn(Boolean(cc?.pf_on));
    setPfPct(Number(cc?.pf_percent) || PF_PERCENT);
    setEsicOn(Boolean(cc?.esic_on));
    setEsicPct(Number(cc?.esic_percent) || ESIC_PERCENT);
    setAdjustments([]);
    if (c.billing_notes) setNotes(c.billing_notes);
  }, []);

  const applySavedAdjustments = useCallback((list: BillAdj[] | null | undefined) => {
    const { pf, esic, manual } = splitAdjustments(Array.isArray(list) ? list : []);
    setPfOn(Boolean(pf));
    setPfPct(pf?.percent ? Number(pf.percent) : PF_PERCENT);
    setEsicOn(Boolean(esic));
    setEsicPct(esic?.percent ? Number(esic.percent) : ESIC_PERCENT);
    setAdjustments(manual);
  }, []);

  const applyClientMemory = useCallback(
    async (targetClientName: string, targetMonth: string) => {
      if (!targetClientName.trim() || editingBillId) return;

      const [yearStr, monthNumStr] = targetMonth.split('-');
      const monthIndex = parseInt(monthNumStr, 10) - 1;
      const targetMonthName = MONTH_NAMES[monthIndex] || '';
      const daysCount = daysInBillMonth(targetMonth);

      setSyncNotice('Checking client memory and attendance ledger…');

      try {
        const { data: previousBill } = await supabase
          .from('bills')
          .select('items, adjustments, notes')
          .ilike('client_name', targetClientName.trim())
          .order('bill_date', { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: attendanceData } = await supabase
          .from('monthly_attendance')
          .select('total_duties, total_ot_hours, guards_data, shift_hours')
          .ilike('unit_name', targetClientName.trim())
          .ilike('month', targetMonthName)
          .eq('year', parseInt(yearStr, 10))
          .maybeSingle();

        let baseLines: BillLine[] = [];

        // 1) the rate card saved on the client always wins
        const clientRec = clients.find((c) => c.company_name.trim().toLowerCase() === targetClientName.trim().toLowerCase());
        const cardLines = clientRec ? rateCardToLines(normalizeRateCard(clientRec.billing_rates), daysCount) : [];

        if (clientRec && cardLines.length > 0) {
          baseLines = cardLines;
          applyClientBillingDefaults(clientRec);
        } else if (previousBill && Array.isArray(previousBill.items) && previousBill.items.length > 0) {
          baseLines = previousBill.items.map((it: any) => {
            const line = fromSavedItem(it);
            return withDuties(
              { ...line, description: it.description || 'Security Guard 12 Hours' },
              (Number(it.qty) || 1) * daysCount
            );
          });

          if (previousBill.adjustments && Array.isArray(previousBill.adjustments)) {
            applySavedAdjustments(previousBill.adjustments);
          }
          if (previousBill.notes) {
            setNotes(previousBill.notes);
          }
        } else {
          const matchingProp = proposals.find(
            (p) => p.client_name.trim().toLowerCase() === targetClientName.trim().toLowerCase()
          );

          if (matchingProp && Array.isArray(matchingProp.service_items) && matchingProp.service_items.length > 0) {
            baseLines = matchingProp.service_items.map((s: any) => {
              const qty = Number(s.count) || 1;
              const monthlyRate = Number(s.perHeadRate) || 0;
              return {
                description: `${s.label || 'Security Guard'} ${s.shift === '8_HOURS' ? '8' : '12'} Hours`,
                qty,
                totalDays: qty * daysCount,
                rate: perDayFromMonthly(monthlyRate, daysCount)
              };
            });
          }
        }

        if (attendanceData && Number(attendanceData.total_duties) > 0) {
          const loggedDuties = Number(attendanceData.total_duties);
          const loggedOt = Number(attendanceData.total_ot_hours) || 0;

          if (baseLines.length > 0) {
            baseLines[0] = withDuties(baseLines[0], loggedDuties);
          } else {
            baseLines = [
              {
                description: `Security Guard (${attendanceData.shift_hours || 12} Hours Shift)`,
                qty: Array.isArray(attendanceData.guards_data) ? attendanceData.guards_data.length : 1,
                totalDays: loggedDuties,
                rate: 516
              }
            ];
          }

          if (loggedOt > 0) {
            const dayRate = baseLines[0] ? dayRateOf(baseLines[0]) : 500;
            const otHourlyRate = Math.round((dayRate || 500) / (attendanceData.shift_hours || 12));
            setAdjustments((prev) => {
              const filtered = prev.filter((a) => !a.label.includes('Overtime'));
              return [...filtered, { label: `Approved Overtime (${loggedOt} hrs @ ₹${otHourlyRate}/hr)`, amount: loggedOt * otHourlyRate }];
            });
          }

          setSyncNotice(
            `Restored client rates & applied verified muster: ${loggedDuties} duty days${loggedOt ? ` + ${loggedOt} OT hrs` : ''}.`
          );
        } else if (baseLines.length > 0) {
          setSyncNotice(
            cardLines.length > 0
              ? `Applied the saved rate card for ${targetClientName} (${daysCount} standard days).`
              : `Restored past rate structure for ${targetClientName} (${daysCount} standard days).`
          );
        } else {
          setSyncNotice(null);
        }

        if (baseLines.length > 0) {
          setItems(baseLines);
        }
      } catch (err) {
        console.error('Failed to restore client billing memory:', err);
        setSyncNotice(null);
      }
    },
    [supabase, proposals, clients, editingBillId, applySavedAdjustments, applyClientBillingDefaults]
  );

  const importClient = (clientId: string) => {
    setSelectedClientId(clientId);
    if (!clientId) return;
    const c = clients.find((x) => x.id === clientId);
    if (!c) return;

    setClientName(c.company_name);
    let addr = c.billing_address || '';
    if (c.gst_number) {
      addr = addr ? `${addr} (GSTIN: ${c.gst_number})` : `GSTIN: ${c.gst_number}`;
    }
    setClientAddress(addr);
    applyClientMemory(c.company_name, billMonth);
  };

  const handleMonthChange = (newMonth: string) => {
    setBillMonth(newMonth);
    if (clientName && !editingBillId) {
      applyClientMemory(clientName, newMonth);
    }
  };

  const patchItem = (i: number, patch: Partial<BillLine>) =>
    setItems((prev) => prev.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));
  const patchAdj = (i: number, patch: Partial<BillAdj>) =>
    setAdjustments((prev) => prev.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));

  const switchRateType = (i: number, type: RateType) =>
    setItems((prev) =>
      prev.map((it, idx) => {
        if (idx !== i || isHourLine(it) === (type === 'HOUR')) return it;
        const shift = shiftOf(it);
        if (type === 'HOUR') {
          const hrs = round4((Number(it.totalDays) || 0) * shift);
          return { ...it, rateType: 'HOUR', shiftHours: shift, hoursInput: hrs ? String(hrs) : '', rate: round2((Number(it.rate) || 0) / shift) };
        }
        return { ...it, rateType: 'DAY', totalDays: lineDuties(it), rate: round2((Number(it.rate) || 0) * shift) };
      })
    );

  const startNew = () => {
    setEditingBillId(null);
    setIsEditingExisting(false);
    setIssuedNo('');
    setSelectedClientId('');
    setProposalId('');
    setClientName('');
    setClientAddress('');
    setItems([emptyItem()]);
    setAdjustments([]);
    setPfOn(false);
    setPfPct(PF_PERCENT);
    setEsicOn(false);
    setEsicPct(ESIC_PERCENT);
    setNotes('');
    setBillDate(localISO());
    setMessage(null);
    setSyncNotice(null);
  };

  const openBill = (b: BillRow) => {
    setEditingBillId(b.id);
    setIsEditingExisting(false);
    setIssuedNo(b.bill_no);
    setBillMonth(b.bill_month);
    setBillDate(b.bill_date);
    setClientName(b.client_name);
    setClientAddress(b.client_address || '');
    setProposalId(b.proposal_id || '');
    setItems((b.items || []).map(fromSavedItem));
    applySavedAdjustments(b.adjustments);
    setNotes(b.notes || '');
    setMessage(null);
    setSyncNotice(`Viewing bill ${b.bill_no}. Click "Edit Bill" above if you need to modify or recalculate.`);
  };

  const problems = useMemo(() => {
    const list: string[] = [];
    if (!clientName.trim()) list.push('Select or enter the client establishment');
    if (!items.some((i) => i.description.trim() && lineDuties(i) > 0 && i.rate > 0))
      list.push('Add at least one line item with duty days and a day rate');
    if (totals.grandTotal <= 0) list.push('Grand total must be above zero');
    return list;
  }, [clientName, items, totals.grandTotal]);

  const saveOrUpdate = async () => {
    if (problems.length || locked) return;
    setSaving(true);
    setMessage(null);

    try {
      if (editingBillId) {
        const { error } = await supabase
          .from('bills')
          .update({
            bill_month: billMonth,
            bill_date: billDate,
            client_name: clientName.trim(),
            client_address: clientAddress.trim(),
            proposal_id: proposalId || null,
            items: toSavedItems(totals.items, items),
            adjustments: allAdjustments,
            notes: notes.trim(),
            total_value: totals.totalValue,
            grand_total: totals.grandTotal
          })
          .eq('id', editingBillId);

        if (error) throw error;

        setIsEditingExisting(false);
        setMessage({ kind: 'ok', text: `Invoice ${issuedNo} updated and overwritten successfully.` });
      } else {
        const { data, error } = await supabase.rpc('app_issue_bill', {
          p: {
            bill_month: billMonth,
            bill_date: billDate,
            client_name: clientName.trim(),
            client_address: clientAddress.trim(),
            proposal_id: proposalId || null,
            items: toSavedItems(totals.items, items),
            adjustments: allAdjustments,
            notes: notes.trim(),
            total_value: totals.totalValue,
            grand_total: totals.grandTotal
          }
        });

        if (error) throw error;

        const saved = data as BillRow;
        setEditingBillId(saved.id);
        setIssuedNo(saved.bill_no);
        setIsEditingExisting(false);
        setMessage({ kind: 'ok', text: `Invoice ${saved.bill_no} created and synchronized with client vault.` });
      }
      load();
    } catch (err: any) {
      setMessage({ kind: 'error', text: `Error saving bill: ${err.message}` });
    } finally {
      setSaving(false);
    }
  };

  const deleteBill = async (b: BillRow) => {
    const confirmDelete = window.confirm(
      `Are you sure you want to completely delete Bill "${b.bill_no}" for ${b.client_name}? This action cannot be undone.`
    );
    if (!confirmDelete) return;

    try {
      const { data, error } = await supabase
        .from('bills')
        .delete()
        .eq('id', b.id)
        .select();

      if (error) throw error;

      if (!data || data.length === 0) {
        throw new Error('Database denied deletion. Please run the SQL delete policy in Supabase.');
      }

      setBills((prev) => prev.filter((item) => item.id !== b.id));
      setMessage({ kind: 'ok', text: `Invoice ${b.bill_no} was permanently deleted.` });

      if (editingBillId === b.id) {
        startNew();
      }
    } catch (err: any) {
      setMessage({ kind: 'error', text: `Could not delete bill: ${err.message}` });
    }
  };

  const handleExportPdf = async () => {
    if (typeof window !== 'undefined' && (window as any).electronAPI?.saveDocketPdf) {
      setExportingPdf(true);
      try {
        const res = await (window as any).electronAPI.saveDocketPdf(`Invoice_${issuedNo || 'Draft'}`, 'Invoices');
        if (res.success) {
          setMessage({ kind: 'ok', text: `PDF exported & opened from Documents/VSF ERP/Invoices.` });
        } else {
          printBillDocument(html);
        }
      } catch {
        printBillDocument(html);
      } finally {
        setExportingPdf(false);
      }
    } else {
      printBillDocument(html);
    }
  };

  const setStatus = async (b: BillRow, status: BillRow['status']) => {
    const { error } = await supabase.from('bills').update({ status }).eq('id', b.id);
    if (error) setMessage({ kind: 'error', text: error.message });
    else load();
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12 animate-in fade-in duration-200">
      <div>
        <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">Billing &amp; Tax Invoices</h1>
        <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
          Automated client invoicing with memory recall for agreed per-day rates, staffing counts, and attendance duty rolls.
        </p>
      </div>

      {message && (
        <div
          role="status"
          className={`rounded-2xl border px-4 py-3.5 text-sm font-semibold flex items-center gap-2.5 shadow-xs ${
            message.kind === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <div className={`w-2 h-2 rounded-full ${message.kind === 'ok' ? 'bg-emerald-600' : 'bg-red-600'}`} />
          <span>{message.text}</span>
        </div>
      )}

      {syncNotice && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-mono font-bold text-amber-900 flex items-center gap-2">
          <Sparkles size={14} className="text-amber-700 shrink-0" />
          <span>{syncNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Form Container */}
        <section className="bg-white border border-slate-200/90 rounded-3xl p-6 sm:p-7 space-y-6 shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-black uppercase text-slate-900 tracking-tight">
                {editingBillId ? (isEditingExisting ? `Editing Bill: ${issuedNo}` : `Viewing Bill: ${issuedNo}`) : 'New Invoice'}
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {editingBillId && !isEditingExisting && (
                <button
                  type="button"
                  onClick={() => setIsEditingExisting(true)}
                  className="text-xs font-bold bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-xl hover:bg-amber-100 flex items-center gap-1.5 cursor-pointer"
                >
                  <Edit3 size={14} /> Edit Bill
                </button>
              )}
              {editingBillId && isEditingExisting && (
                <button
                  type="button"
                  onClick={() => setIsEditingExisting(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
              <button
                type="button"
                onClick={startNew}
                className="text-xs font-bold text-red-700 hover:underline flex items-center gap-1 cursor-pointer"
              >
                <FilePlus2 size={15} /> Create New
              </button>
            </div>
          </div>

          {/* Client Selection */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                Select Approved Contract Client (Auto-Recalls Rates &amp; Duties)
              </label>
              <select
                className={inputStyle}
                value={selectedClientId}
                disabled={locked}
                onChange={(e) => importClient(e.target.value)}
              >
                <option value="">Choose an approved client…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.company_name} {c.gst_number ? `(GST: ${c.gst_number})` : ''}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                Billing Month
              </label>
              <input
                type="month"
                className={inputStyle}
                value={billMonth}
                disabled={locked}
                onChange={(e) => handleMonthChange(e.target.value)}
              />
            </div>

            <div>
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                Bill Issue Date
              </label>
              <input
                type="date"
                className={inputStyle}
                value={billDate}
                disabled={locked}
                onChange={(e) => setBillDate(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                Establishment Name *
              </label>
              <input
                className={inputStyle}
                value={clientName}
                disabled={locked}
                onChange={(e) => setClientName(e.target.value)}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                Billing &amp; Premises Address
              </label>
              <input
                className={inputStyle}
                value={clientAddress}
                disabled={locked}
                onChange={(e) => setClientAddress(e.target.value)}
              />
            </div>
          </div>

          {/* Line items */}
          <div className="space-y-3 pt-2">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                  Service Line Items &amp; Manpower Duties
                </h3>
                <p className="text-[10px] font-mono text-slate-400">
                  Per Day: Duties &times; Day Rate &nbsp;|&nbsp; Per Hour: Hours &times; Hour Rate (12 hrs = 1 duty)
                </p>
              </div>
              {!locked && (
                <button
                  type="button"
                  onClick={() => setItems((p) => [...p, emptyItem()])}
                  className="px-3 py-1 bg-red-50 text-red-700 text-xs font-bold rounded-lg hover:bg-red-100 flex items-center gap-1 cursor-pointer"
                >
                  <Plus size={14} /> Add Line
                </button>
              )}
            </div>

            <div className="space-y-3">
              {items.map((it, i) => {
                const hourly = isHourLine(it);
                const shift = shiftOf(it);
                const parsed = parseHours(it.hoursInput);
                const numInput =
                  '[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none';
                return (
                  <div key={i} className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70 space-y-3">
                    <div className="grid grid-cols-12 gap-3 items-end">
                      <div className="col-span-12 sm:col-span-6">
                        <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Service Post Description
                        </label>
                        <input
                          className={inputStyle}
                          value={it.description}
                          disabled={locked}
                          onChange={(e) => patchItem(i, { description: e.target.value })}
                        />
                      </div>

                      <div className="col-span-8 sm:col-span-4">
                        <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Rate Basis
                        </label>
                        <div className="grid grid-cols-2 h-10 rounded-xl border border-slate-300 overflow-hidden bg-white">
                          {(['DAY', 'HOUR'] as RateType[]).map((t) => (
                            <button
                              key={t}
                              type="button"
                              disabled={locked}
                              onClick={() => switchRateType(i, t)}
                              className={`text-xs font-bold transition cursor-pointer disabled:cursor-not-allowed ${
                                (t === 'HOUR') === hourly ? 'bg-red-700 text-white' : 'text-slate-600 hover:bg-slate-100'
                              }`}
                            >
                              {t === 'DAY' ? 'Per Day' : 'Per Hour'}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="col-span-4 sm:col-span-2">
                        <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                          Staff Qty
                        </label>
                        <input
                          type="number"
                          min={0}
                          className={`${inputStyle} text-center font-bold font-mono ${numInput}`}
                          value={it.qty || ''}
                          disabled={locked}
                          onChange={(e) => patchItem(i, { qty: Number(e.target.value) })}
                        />
                      </div>
                    </div>

                    {hourly ? (
                      <div className="grid grid-cols-12 gap-3 items-end">
                        <div className="col-span-4 sm:col-span-3">
                          <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                            1 Duty =
                          </label>
                          <select
                            className={inputStyle}
                            value={shift}
                            disabled={locked}
                            onChange={(e) => patchItem(i, { shiftHours: Number(e.target.value) })}
                          >
                            <option value={12}>12 hrs</option>
                            <option value={8}>8 hrs</option>
                          </select>
                        </div>
                        <div className="col-span-8 sm:col-span-5">
                          <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Total Hours (e.g. 9 or 12+12+9)
                          </label>
                          <input
                            inputMode="decimal"
                            className={`${inputStyle} text-center font-mono font-bold`}
                            placeholder="e.g. 9  or  12+12+9"
                            value={it.hoursInput ?? ''}
                            disabled={locked}
                            onChange={(e) => patchItem(i, { hoursInput: e.target.value })}
                          />
                        </div>
                        <div className="col-span-12 sm:col-span-4">
                          <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Hour Rate (₹ / hr)
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.01"
                            className={`${inputStyle} text-right font-mono font-bold ${numInput}`}
                            value={it.rate || ''}
                            disabled={locked}
                            onChange={(e) => patchItem(i, { rate: Number(e.target.value) })}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-12 gap-3 items-end">
                        <div className="col-span-6">
                          <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Total Duties
                          </label>
                          <input
                            type="number"
                            min={0}
                            step="0.5"
                            className={`${inputStyle} text-center font-mono font-bold ${numInput}`}
                            value={it.totalDays || ''}
                            disabled={locked}
                            onChange={(e) => patchItem(i, { totalDays: Number(e.target.value) })}
                          />
                        </div>
                        <div className="col-span-6">
                          <label className="block text-[10px] font-mono font-bold uppercase tracking-wider text-slate-500 mb-1">
                            Day Rate (₹)
                          </label>
                          <input
                            type="number"
                            min={0}
                            className={`${inputStyle} text-right font-mono font-bold ${numInput}`}
                            value={it.rate || ''}
                            disabled={locked}
                            onChange={(e) => patchItem(i, { rate: Number(e.target.value) })}
                          />
                        </div>
                      </div>
                    )}

                    {hourly && (
                      <p className="text-[11px] font-mono font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-1.5">
                        {parsed.parts.length > 1 ? `${parsed.parts.join(' + ')} = ` : ''}
                        {fmtDuty(parsed.total)} hrs &divide; {shift} = {fmtDuty(lineDuties(it))} duties
                      </p>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-slate-200/60">
                      <div className="text-xs font-semibold text-slate-500">
                        Duties: <span className="font-mono font-black text-slate-900">{fmtDuty(lineDuties(it))}</span>
                        {'  '}| Line Subtotal:{' '}
                        <span className="text-sm font-black text-slate-900 tabular-nums font-mono">
                          ₹{formatBillAmount(totals.items[i]?.amount ?? 0)}
                        </span>
                      </div>
                      {!locked && items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setItems((p) => p.filter((_, idx) => idx !== i))}
                          className="text-xs font-semibold text-slate-400 hover:text-red-700 transition flex items-center gap-1 cursor-pointer"
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between rounded-xl bg-slate-100 px-4 py-2.5">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">Total Duties (all lines)</span>
              <span className="text-base font-black font-mono text-slate-900">{fmtDuty(totalDuties)}</span>
            </div>
          </div>

          {/* Compliance / Statutory */}
          <div className="space-y-3 pt-2">
            <div>
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">Compliance / Statutory Charges</h3>
              <p className="text-[10px] font-mono text-slate-400">
                Tick to add on the Total Basic Amount (₹{formatBillAmount(baseAmount)})
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                { key: 'pf', title: 'Provident Fund (EPF)', on: pfOn, setOn: setPfOn, pct: pfPct, setPct: setPfPct },
                { key: 'esic', title: 'ESIC', on: esicOn, setOn: setEsicOn, pct: esicPct, setPct: setEsicPct }
              ].map((c) => {
                const amt = c.on ? round2((baseAmount * (Number(c.pct) || 0)) / 100) : 0;
                return (
                  <div
                    key={c.key}
                    className={`rounded-2xl border p-3.5 transition ${
                      c.on ? 'border-red-300 bg-red-50/60' : 'border-slate-200 bg-slate-50/70'
                    }`}
                  >
                    <label className="flex items-center gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={c.on}
                        disabled={locked}
                        onChange={(e) => c.setOn(e.target.checked)}
                        className="w-4 h-4 accent-red-700"
                      />
                      <span className="text-sm font-bold text-slate-900">{c.title}</span>
                    </label>
                    <div className="mt-2.5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min={0}
                          step="0.01"
                          value={c.pct}
                          disabled={locked || !c.on}
                          onChange={(e) => c.setPct(Number(e.target.value))}
                          className="w-20 h-8 px-2 text-right bg-white border border-slate-300 rounded-lg text-xs font-mono font-bold outline-none focus:border-red-700 disabled:bg-slate-100 disabled:text-slate-400"
                        />
                        <span className="text-xs font-bold text-slate-500">%</span>
                      </div>
                      <span className="text-sm font-black font-mono tabular-nums text-slate-900">
                        {c.on ? `+ ₹${formatBillAmount(amt)}` : '—'}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Other adjustments & deductions */}
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">Adjustments / Overtime / Deductions</h3>
                <p className="text-[10px] font-mono text-slate-400">
                  Choose Add (+) or Deduct (&minus;) and type the amount without a minus sign
                </p>
              </div>
              {!locked && (
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAdjustments((p) => [...p, { label: '', amount: 0, kind: 'ADDITION' }])}
                    className="px-3 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} /> Addition
                  </button>
                  <button
                    type="button"
                    onClick={() => setAdjustments((p) => [...p, { label: 'Advance Deduction', amount: 0, kind: 'DEDUCTION' }])}
                    className="px-3 py-1 bg-red-50 hover:bg-red-100 text-red-700 text-xs font-bold rounded-lg flex items-center gap-1 cursor-pointer"
                  >
                    <Plus size={14} /> Deduction
                  </button>
                </div>
              )}
            </div>
            {adjustments.map((a, i) => {
              const kind: AdjKind = adjKind(a) === 'DEDUCTION' ? 'DEDUCTION' : 'ADDITION';
              const abs = Math.abs(Number(a.amount) || 0);
              return (
                <div key={i} className="flex items-center gap-2">
                  <select
                    value={kind}
                    disabled={locked}
                    onChange={(e) => {
                      const k = e.target.value as AdjKind;
                      patchAdj(i, { kind: k, amount: k === 'DEDUCTION' ? -abs : abs });
                    }}
                    className={`h-10 px-2 rounded-xl border text-xs font-bold outline-none cursor-pointer ${
                      kind === 'DEDUCTION' ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-white text-slate-700'
                    }`}
                  >
                    <option value="ADDITION">Add (+)</option>
                    <option value="DEDUCTION">Deduct (−)</option>
                  </select>
                  <input
                    className={`${inputStyle} flex-1`}
                    placeholder={kind === 'DEDUCTION' ? 'e.g. Advance Deduction / Penalty' : 'e.g. Overtime or Material Allowance'}
                    value={a.label}
                    disabled={locked}
                    onChange={(e) => patchAdj(i, { label: e.target.value })}
                  />
                  <input
                    type="number"
                    min={0}
                    className={`${inputStyle} w-32 text-right font-mono font-bold`}
                    placeholder="₹ Amount"
                    value={abs || ''}
                    disabled={locked}
                    onChange={(e) => {
                      const v = Math.abs(Number(e.target.value) || 0);
                      patchAdj(i, { kind, amount: kind === 'DEDUCTION' ? -v : v });
                    }}
                  />
                  {!locked && (
                    <button
                      type="button"
                      onClick={() => setAdjustments((p) => p.filter((_, idx) => idx !== i))}
                      className="p-2 text-slate-400 hover:text-red-700"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Invoice Notes / Remarks (Prints in Bottom-Left Box) */}
          <div className="space-y-2 pt-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
                  Invoice Notes / Remarks (Separate Notes Block)
                </h3>
                <p className="text-[10px] font-mono text-slate-400">
                  Prints in its own Notes block (not inside the Compliance box)
                </p>
              </div>
              {!locked && (
                <div className="flex flex-wrap gap-1.5">
                  {[
                    'Verified attendance muster sheet attached.',
                    'Payment due within 7 days via NEFT/RTGS.',
                    'Approved extra festival / reliever duties included.'
                  ].map((snippet, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setNotes((prev) => (prev.trim() ? `${prev.trim()}\n${snippet}` : snippet))}
                      className="px-2 py-0.5 rounded-md bg-slate-100 hover:bg-slate-200 text-slate-700 text-[10px] font-semibold transition cursor-pointer"
                    >
                      + {snippet.split(' ').slice(0, 3).join(' ')}...
                    </button>
                  ))}
                </div>
              )}
            </div>
            <textarea
              rows={3}
              disabled={locked}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Write payment instructions, attendance sheet reference, or special remarks here..."
              className="w-full p-3 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-900 outline-none focus:border-red-700 focus:ring-2 focus:ring-red-700/20 transition disabled:bg-slate-50"
            />
          </div>

          {/* Grand Total */}
          <div className="rounded-2xl bg-slate-950 text-white p-5 shadow-inner space-y-3">
            <div className="space-y-1 text-xs font-mono text-slate-300">
              <div className="flex justify-between">
                <span>Total Duties</span>
                <span className="font-bold text-white">{fmtDuty(totalDuties)}</span>
              </div>
              <div className="flex justify-between">
                <span>Total Basic Amount</span>
                <span className="font-bold text-white">₹{formatBillAmount(totals.totalValue)}</span>
              </div>
              {statutoryTotal > 0 && (
                <div className="flex justify-between">
                  <span>+ Compliance (PF / ESIC)</span>
                  <span className="font-bold text-white">₹{formatBillAmount(statutoryTotal)}</span>
                </div>
              )}
              {addTotal > 0 && (
                <div className="flex justify-between">
                  <span>+ Additions / Overtime</span>
                  <span className="font-bold text-white">₹{formatBillAmount(addTotal)}</span>
                </div>
              )}
              {dedTotal > 0 && (
                <div className="flex justify-between text-red-300">
                  <span>&minus; Deductions</span>
                  <span className="font-bold">&minus; ₹{formatBillAmount(dedTotal)}</span>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between border-t border-slate-800 pt-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Grand Total Payable</span>
              <span className="text-2xl font-black tabular-nums text-amber-400 font-mono">
                ₹{formatBillAmount(totals.grandTotal)}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <button
              onClick={saveOrUpdate}
              disabled={saving || (locked && !isEditingExisting) || problems.length > 0}
              className="flex-1 py-3.5 px-6 rounded-2xl bg-red-700 hover:bg-red-800 disabled:bg-slate-200 disabled:text-slate-400 text-white font-black text-xs uppercase tracking-wider shadow-md shadow-red-700/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
            >
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              {editingBillId ? (isEditingExisting ? `Save Changes & Overwrite (${issuedNo})` : `Viewing ${issuedNo}`) : 'Save and Generate Bill No'}
            </button>
            <button
              onClick={handleExportPdf}
              disabled={exportingPdf}
              className="py-3.5 px-6 rounded-2xl border-2 border-slate-200 hover:border-red-700 hover:text-red-700 font-bold text-xs uppercase tracking-wider transition flex items-center justify-center gap-2 cursor-pointer bg-white"
            >
              {exportingPdf ? <Loader2 size={16} className="animate-spin" /> : <Printer size={16} />} Print / Export PDF
            </button>
          </div>
        </section>

        {/* Live Preview Container */}
        <section className="space-y-6">
          <div className="bg-white border border-slate-200/90 rounded-3xl p-3 shadow-sm">
            <iframe title="Bill preview" srcDoc={html} className="w-full rounded-2xl bg-white border border-slate-100" style={{ height: 800 }} />
          </div>

          {/* Recent Invoices Ledger */}
          <div className="bg-white border border-slate-200/90 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-slate-900">Recent Generated Invoices</h2>
              <span className="text-xs font-semibold text-slate-400">{bills.length} saved</span>
            </div>

            {loading ? (
              <p className="text-sm text-slate-400 py-4 text-center font-mono">Loading invoices…</p>
            ) : bills.length === 0 ? (
              <p className="text-sm text-slate-400 py-4 text-center font-mono">No invoices saved yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {bills.map((b) => (
                  <li key={b.id} className="py-3.5 flex items-center justify-between gap-3">
                    <button onClick={() => openBill(b)} className="text-left min-w-0 cursor-pointer">
                      <p className="text-sm font-bold text-slate-900 hover:text-red-700 transition truncate">{b.client_name}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {b.bill_no} · {billMonthLabel(b.bill_month)} · ₹{formatBillAmount(b.grand_total)}
                      </p>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          openBill(b);
                          setIsEditingExisting(true);
                        }}
                        className="p-1.5 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 rounded-lg flex items-center gap-1 cursor-pointer"
                        title="Edit bill"
                      >
                        <Edit3 size={14} /> Edit
                      </button>
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          b.status === 'PAID'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : b.status === 'CANCELLED'
                              ? 'bg-slate-100 text-slate-500 border-slate-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                        }`}
                      >
                        {b.status}
                      </span>
                      {b.status === 'ISSUED' && (
                        <div className="flex items-center gap-1">
                          <button onClick={() => setStatus(b, 'PAID')} title="Mark paid" className="p-1 text-emerald-600 hover:text-emerald-800">
                            <CheckCircle2 size={16} />
                          </button>
                          <button onClick={() => setStatus(b, 'CANCELLED')} title="Cancel bill" className="p-1 text-slate-400 hover:text-red-700">
                            <Ban size={16} />
                          </button>
                        </div>
                      )}
                      <button
                        onClick={() => deleteBill(b)}
                        title="Delete bill permanently"
                        className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition cursor-pointer"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function BillingPage() {
  return (
    <Suspense
      fallback={
        <div className="py-20 text-center font-mono text-sm text-slate-400 flex flex-col items-center gap-2">
          <Loader2 className="animate-spin text-red-700" size={24} />
          <span>Loading billing and contract accounts...</span>
        </div>
      }
    >
      <BillingContent />
    </Suspense>
  );
}
