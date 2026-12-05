"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useRequireAuthRedirect } from "@/lib/api";

export default function LeadsPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);
  const qc = useQueryClient();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", companyName: "", source: "referral" });
  const [error, setError] = useState<string | null>(null);

  const leads = useQuery({ queryKey: ["leads"], queryFn: () => api.leads.list("?pageSize=50") });

  const create = useMutation({
    mutationFn: () => api.leads.create(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["leads"] });
      setForm({ firstName: "", lastName: "", email: "", companyName: "", source: "referral" });
      setError(null);
    },
    onError: (err: any) => setError(err.message),
  });

  const score = useMutation({ mutationFn: (id: string) => api.leads.score(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["leads"] }) });
  const convert = useMutation({ mutationFn: (id: string) => api.leads.convert(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["leads"] }) });

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Leads</h1>

      <form
        onSubmit={(e) => { e.preventDefault(); create.mutate(); }}
        className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 md:grid-cols-5 gap-2 items-end"
      >
        <input required placeholder="First name" className="border rounded px-2 py-1.5 text-sm" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
        <input placeholder="Last name" className="border rounded px-2 py-1.5 text-sm" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        <input placeholder="Email" className="border rounded px-2 py-1.5 text-sm" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <input placeholder="Company" className="border rounded px-2 py-1.5 text-sm" value={form.companyName} onChange={(e) => setForm({ ...form, companyName: e.target.value })} />
        <button className="bg-indigo-600 text-white rounded px-3 py-1.5 text-sm">Add lead</button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="p-2">Name</th><th>Email</th><th>Company</th><th>Score</th><th>Status</th><th></th></tr>
          </thead>
          <tbody>
            {(leads.data?.data || []).map((l: any) => (
              <tr key={l.id} className="border-t border-slate-100">
                <td className="p-2">{l.first_name} {l.last_name}</td>
                <td>{l.email}</td>
                <td>{l.company_name}</td>
                <td>{l.score ?? 0}</td>
                <td><span className="text-xs bg-slate-100 rounded px-2 py-0.5">{l.status}</span></td>
                <td className="p-2 space-x-2">
                  <button className="text-xs text-indigo-600" onClick={() => score.mutate(l.id)}>Re-score</button>
                  {l.status !== "converted" && (
                    <button className="text-xs text-emerald-600" onClick={() => convert.mutate(l.id)}>Convert</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
