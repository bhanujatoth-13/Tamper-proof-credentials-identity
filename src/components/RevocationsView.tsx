'use client';

import { useMemo, useState } from 'react';
import { ShieldOff, Search, FileSearch } from 'lucide-react';
import type { RevocationRecord } from '../types';
import { formatFirestoreDate } from '../lib/registry';

interface RevocationsViewProps {
  revocations: RevocationRecord[];
  loading: boolean;
  onInspectId: (credentialId: string) => void;
}

export function RevocationsView({
  revocations,
  loading,
  onInspectId,
}: RevocationsViewProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return revocations.filter((r) => {
      if (!q) return true;
      return (
        r.credentialId.toLowerCase().includes(q) ||
        r.credentialTitle.toLowerCase().includes(q) ||
        r.reason.toLowerCase().includes(q) ||
        r.issuerDid.toLowerCase().includes(q)
      );
    });
  }, [revocations, query]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Revocation Ledger</h1>
        <p className="mt-1 text-sm text-slate-600">
          Append-only audit trail of permanently revoked credentials. Entries cannot be modified or
          deleted.
        </p>
      </div>

      <div className="relative max-w-sm">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          placeholder="Search revoked ID, title, or reason…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/20 focus:border-[#1D4ED8]"
        />
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-11 bg-slate-100 rounded-md animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <ShieldOff className="w-6 h-6 text-slate-400 mx-auto mb-3" />
            <p className="text-sm font-medium text-slate-900">No revocations recorded</p>
            <p className="mt-1 text-sm text-slate-500 max-w-md mx-auto">
              When a credential is revoked from the Credential Vault, its permanent audit entry
              appears here immediately.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th className="px-6 py-3">Credential</th>
                  <th className="px-4 py-3">Issuer DID</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Revoked</th>
                  <th className="px-6 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filtered.map((item) => (
                  <tr key={item.credentialId} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-3.5">
                      <p className="font-medium text-slate-900">{item.credentialTitle}</p>
                      <p className="font-mono text-xs text-slate-400 mt-0.5">{item.credentialId}</p>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-xs text-slate-500">
                      {item.issuerDid.slice(0, 22)}…
                    </td>
                    <td className="px-4 py-3.5 text-slate-700 max-w-xs">{item.reason}</td>
                    <td className="px-4 py-3.5 font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatFirestoreDate(item.createdAt)}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectId(item.credentialId)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#1D4ED8] hover:text-[#1E40AF] cursor-pointer whitespace-nowrap"
                      >
                        <FileSearch className="w-3.5 h-3.5" />
                        Verify
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
