'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Link from 'next/link';
import {
  ShieldCheck,
  Plus,
  Search,
  Phone,
  Building2,
  Trash2,
  Edit3,
  Printer,
  Loader2,
  FileText,
  IndianRupee,
  Users,
  Briefcase,
  Calendar
} from 'lucide-react';
import { getSupabase } from '@/lib/supabaseBrowser';
import PrivateImage from '@/lib/PrivateImage';
import GuardWizard from '@/lib/GuardWizard';
import EmployeeDocsDialog from '@/lib/EmployeeDocsDialog';
import { ROLE_BADGE, ROLE_OPTIONS, roleText, type GuardProfile } from '@/lib/guardTypes';
import { deletePrivateFile, parsePrivateRef } from '@/lib/privateFiles';

interface ClientOption {
  id: string;
  company_name: string;
}

export default function GuardsMasterPage() {
  const supabase = useMemo(() => getSupabase(), []);

  const [guards, setGuards] = useState<GuardProfile[]>([]);
  const [clients, setClients] = useState<ClientOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [unitFilter, setUnitFilter] = useState<string>('ALL');

  // Registration / edit form (wide, step-by-step)
  const [wizard, setWizard] = useState<{ mode: 'new' | 'edit'; guard: GuardProfile | null } | null>(null);
  // Print employee documents (language dropdown) for one guard
  const [printGuard, setPrintGuard] = useState<GuardProfile | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    const [guardsRes, clientsRes] = await Promise.all([
      supabase.from('guards').select('*').order('created_at', { ascending: false }),
      supabase.from('clients').select('id, company_name').eq('status', 'ACTIVE').order('company_name', { ascending: true })
    ]);

    if (!guardsRes.error && guardsRes.data) {
      setGuards(guardsRes.data as GuardProfile[]);
    }
    if (!clientsRes.error && clientsRes.data) {
      setClients(clientsRes.data as ClientOption[]);
    }
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleDeleteGuard = async (g: GuardProfile) => {
    const ok = window.confirm(`Permanently delete employee "${g.full_name}" (${g.id})? This cannot be undone.`);
    if (!ok) return;

    // remember the private files (documents + photo) so they can be removed with the guard
    const { data: docRows } = await supabase.from('guard_documents').select('file_url').eq('guard_id', g.id);

    const { error } = await supabase.from('guards').delete().eq('id', g.id);
    if (error) {
      alert('Could not delete this employee. Please try again.');
      return;
    }
    setGuards((prev) => prev.filter((item) => item.id !== g.id));

    await supabase.from('guard_documents').delete().eq('guard_id', g.id);
    const refs = [...((docRows as { file_url: string }[] | null) || []).map((d) => d.file_url), g.photo_url]
      .map((u) => parsePrivateRef(u))
      .filter((r): r is { bucket: string; path: string } => !!r);
    for (const r of refs) {
      try {
        await deletePrivateFile(r.bucket, r.path);
      } catch {
        /* the record is gone; a leftover file can be removed later */
      }
    }
  };

  // Operational Metrics
  const metrics = useMemo(() => {
    const total = guards.length;
    const active = guards.filter((g) => g.status === 'ACTIVE').length;
    const deployed = guards.filter((g) => g.status === 'ACTIVE' && g.assigned_unit?.trim()).length;
    const monthlyLiability = guards
      .filter((g) => g.status === 'ACTIVE')
      .reduce((sum, g) => sum + (Number(g.monthly_salary) || 0), 0);

    return { total, active, deployed, monthlyLiability };
  }, [guards]);

  // Unique list of assigned units currently in guards + clients list
  const allUnitOptions = useMemo(() => {
    const set = new Set<string>();
    clients.forEach((c) => set.add(c.company_name.trim().toUpperCase()));
    guards.forEach((g) => {
      if (g.assigned_unit?.trim()) set.add(g.assigned_unit.trim().toUpperCase());
    });
    return Array.from(set).sort();
  }, [clients, guards]);

  const filteredGuards = useMemo(() => {
    return guards.filter((g) => {
      const matchSearch =
        g.full_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        g.mobile.includes(searchQuery) ||
        (g.assigned_unit && g.assigned_unit.toLowerCase().includes(searchQuery.toLowerCase()));

      const matchRole = roleFilter === 'ALL' || g.role === roleFilter;
      const matchStatus = statusFilter === 'ALL' || g.status === statusFilter;
      const matchUnit =
        unitFilter === 'ALL' ||
        (unitFilter === 'UNASSIGNED'
          ? !g.assigned_unit?.trim()
          : g.assigned_unit?.trim().toUpperCase() === unitFilter.trim().toUpperCase());

      return matchSearch && matchRole && matchStatus && matchUnit;
    });
  }, [guards, searchQuery, roleFilter, statusFilter, unitFilter]);

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-20 font-sans">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-black text-slate-900 tracking-tight uppercase">
              Staff &amp; Guard Master Ledger
            </h1>
            <span className="px-2.5 py-0.5 rounded-full bg-red-100 text-red-800 text-[11px] font-bold font-mono">
              {metrics.total} Registered
            </span>
          </div>
          <p className="text-xs sm:text-sm font-medium text-slate-500 mt-0.5">
            Personnel profiles, verified wages, unit postings, and linked salary audit records.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Link
            href="/admin/attendance"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 font-bold text-xs uppercase tracking-wider shadow-2xs transition"
          >
            <Calendar size={15} className="text-amber-600" />
            <span>Open Duty Muster</span>
          </Link>

          <button
            onClick={() => setWizard({ mode: 'new', guard: null })}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-red-700 hover:bg-red-800 text-white font-bold text-xs uppercase tracking-wider shadow-md shadow-red-700/20 transition cursor-pointer"
          >
            <Plus size={16} className="text-amber-300" />
            <span>Enroll New Guard</span>
          </button>
        </div>
      </div>

      {/* Top Operational Metrics Banner */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Active Staff</span>
            <Users size={16} className="text-emerald-700" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{metrics.active}</p>
          <span className="text-[10.5px] text-emerald-800 font-semibold block">In active service</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Site Deployments</span>
            <Briefcase size={16} className="text-blue-700" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{metrics.deployed}</p>
          <span className="text-[10.5px] text-slate-500 font-medium block">Assigned to client units</span>
        </div>

        <div className="bg-white border border-slate-200/90 rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Reserve / Reliever</span>
            <ShieldCheck size={16} className="text-amber-600" />
          </div>
          <p className="text-2xl font-black font-mono text-slate-900">{metrics.active - metrics.deployed}</p>
          <span className="text-[10.5px] text-slate-500 font-medium block">Unassigned buffer force</span>
        </div>

        <div className="bg-slate-950 text-white rounded-2xl p-4 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-slate-400">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider">Monthly Base Wage Bill</span>
            <IndianRupee size={15} className="text-amber-400" />
          </div>
          <p className="text-2xl font-black font-mono text-amber-400">
            ₹{metrics.monthlyLiability.toLocaleString('en-IN')}
          </p>
          <span className="text-[10px] text-slate-400 font-mono block">Estimated standard salary load</span>
        </div>
      </div>

      {/* Control Strip */}
      <div className="bg-white border border-slate-200/90 rounded-2xl p-4 space-y-3 shadow-xs">
        <div className="flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative w-full md:w-80">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search guard by name, ID, phone, site..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-[#FBFBF9] border border-slate-200 rounded-xl text-xs sm:text-sm font-medium focus:outline-none focus:border-red-700 focus:bg-white transition"
            />
          </div>

          {/* Role and Status Filters */}
          <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0">
            <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
              {[{ key: 'ALL', label: 'All Ranks' }, ...ROLE_OPTIONS.map((o) => ({ key: o.key as string, label: o.tab }))].map((r) => (
                <button
                  key={r.key}
                  onClick={() => setRoleFilter(r.key)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold uppercase tracking-wider transition cursor-pointer ${
                    roleFilter === r.key ? 'bg-white text-slate-900 shadow-2xs font-black' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1">
              {['ALL', 'ACTIVE', 'ON_LEAVE', 'TERMINATED'].map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold uppercase tracking-wider transition cursor-pointer ${
                    statusFilter === st ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {st.replace('_', ' ')}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Client Unit Filter Bar */}
        <div className="pt-2 border-t border-slate-100 flex items-center gap-1.5 overflow-x-auto text-xs pb-1">
          <span className="text-[10px] font-mono font-bold uppercase text-slate-400 shrink-0 mr-1 flex items-center gap-1">
            <Building2 size={12} /> Post Unit:
          </span>
          <button
            type="button"
            onClick={() => setUnitFilter('ALL')}
            className={`px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
              unitFilter === 'ALL' ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            All Sites
          </button>
          <button
            type="button"
            onClick={() => setUnitFilter('UNASSIGNED')}
            className={`px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
              unitFilter === 'UNASSIGNED' ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            Unassigned / Buffer
          </button>
          {allUnitOptions.map((unit) => (
            <button
              key={unit}
              type="button"
              onClick={() => setUnitFilter(unit)}
              className={`px-3 py-1 rounded-lg font-bold text-[11px] uppercase tracking-wider shrink-0 transition cursor-pointer ${
                unitFilter === unit ? 'bg-red-700 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {unit}
            </button>
          ))}
        </div>
      </div>

      {/* Main Roster Table */}
      <div className="bg-white border border-slate-200/90 rounded-3xl overflow-hidden shadow-xs">
        {loading ? (
          <div className="py-20 text-center flex flex-col items-center justify-center gap-2 font-mono">
            <Loader2 className="h-8 w-8 text-red-700 animate-spin" />
            <span className="text-xs font-bold text-slate-400 uppercase">Synchronizing personnel records...</span>
          </div>
        ) : filteredGuards.length === 0 ? (
          <div className="p-16 text-center space-y-3">
            <ShieldCheck size={36} className="text-slate-300 mx-auto" />
            <h3 className="text-sm font-bold text-slate-800 uppercase">No Personnel Matching Criteria</h3>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Clear filters or click &quot;Enroll New Guard&quot; to onboard staff.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-mono font-bold text-slate-500 uppercase tracking-wider">
                  <th className="py-3.5 px-4">Guard Identification</th>
                  <th className="py-3.5 px-4">Rank / Post</th>
                  <th className="py-3.5 px-4">Current Deployment</th>
                  <th className="py-3.5 px-4 text-right">Agreed Wage</th>
                  <th className="py-3.5 px-4 text-center">Status</th>
                  <th className="py-3.5 px-4 text-center">Audit &amp; Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {filteredGuards.map((g) => (
                  <tr key={g.id} className="hover:bg-slate-50/70 transition">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center font-bold text-slate-700 uppercase shrink-0 relative">
                          <PrivateImage
                            src={g.photo_url}
                            alt={g.full_name}
                            className="w-full h-full object-cover"
                            fallback={<span className="text-sm">{g.full_name.charAt(0)}</span>}
                          />
                        </div>
                        <div>
                          <span className="font-bold text-slate-900 block text-sm">{g.full_name}</span>
                          <span className="text-[10px] text-slate-400 font-mono">
                            {g.id} &bull; S/O {g.father_name || 'N/A'}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <span
                        className={`text-[9.5px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border ${
                          ROLE_BADGE[g.role] || 'bg-slate-100 text-slate-700 border-slate-200'
                        }`}
                      >
                        {roleText(g)}
                      </span>
                    </td>

                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-800 block truncate max-w-xs">
                        {g.assigned_unit || 'Unassigned / Reserve'}
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono flex items-center gap-1">
                        <Phone size={10} /> {g.mobile}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <span className="font-mono font-bold text-slate-900 block">
                        ₹{Number(g.monthly_salary).toLocaleString('en-IN')}/mo
                      </span>
                      <span className="text-[10px] text-slate-400 font-mono">
                        ≈ ₹{Math.round(g.monthly_salary / 30)}/day
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`text-[9px] font-mono font-bold uppercase px-2 py-0.5 rounded-full border ${
                          g.status === 'ACTIVE'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : g.status === 'ON_LEAVE'
                            ? 'bg-amber-50 text-amber-800 border-amber-200'
                            : 'bg-slate-100 text-slate-500 border-slate-200'
                        }`}
                      >
                        {g.status.replace('_', ' ')}
                      </span>
                    </td>

                    <td className="py-3.5 px-4 text-center">
                      <div className="flex items-center justify-center gap-1.5">
                        <Link
                          href={`/admin/guards/salary-slip?guardId=${g.id}`}
                          className="px-2 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 text-[11px] font-bold flex items-center gap-1 transition"
                          title="View monthly salary calculation and media receipts"
                        >
                          <FileText size={13} />
                          <span>Slip &amp; Proofs</span>
                        </Link>

                        <button
                          onClick={() => setPrintGuard(g)}
                          className="p-1.5 text-slate-500 hover:text-sky-700 hover:bg-sky-50 rounded-lg transition"
                          title="Print employee documents (English / Hindi)"
                        >
                          <Printer size={14} />
                        </button>

                        <button
                          onClick={() => setWizard({ mode: 'edit', guard: g })}
                          className="p-1.5 text-slate-500 hover:text-amber-700 hover:bg-amber-50 rounded-lg transition"
                          title="Edit Profile"
                        >
                          <Edit3 size={14} />
                        </button>

                        <button
                          onClick={() => handleDeleteGuard(g)}
                          className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded-lg transition"
                          title="Delete Record"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {printGuard && <EmployeeDocsDialog guard={printGuard} onClose={() => setPrintGuard(null)} />}

      {wizard && (
        <GuardWizard
          key={wizard.mode === 'edit' ? wizard.guard?.id : 'new'}
          mode={wizard.mode}
          guard={wizard.guard}
          guards={guards}
          unitOptions={allUnitOptions}
          onClose={() => setWizard(null)}
          onSaved={loadData}
        />
      )}
    </div>
  );
}
