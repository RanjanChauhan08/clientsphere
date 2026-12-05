"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useRequireAuthRedirect } from "@/lib/api";

export default function CompaniesPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", domain: "", industry: "" });
  const [error, setError] = useState<string | null>(null);

  const companies = useQuery({ queryKey: ["companies"], queryFn: () => api.companies.list("?pageSize=50") });
  const create = useMutation({
    mutationFn: () => api.companies.create(form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["companies"] }); setForm({ name: "", domain: "", industry: "" }); setError(null); },
    onError: (err: any) => setError(err.message),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Companies</h1>
      <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
        <input required placeholder="Name" className="border rounded px-2 py-1.5 text-sm" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
        <input placeholder="Domain" className="border rounded px-2 py-1.5 text-sm" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} />
        <input placeholder="Industry" className="border rounded px-2 py-1.5 text-sm" value={form.industry} onChange={(e) => setForm({ ...form, industry: e.target.value })} />
        <button className="bg-indigo-600 text-white rounded px-3 py-1.5 text-sm">Add company</button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr><th className="p-2">Name</th><th>Domain</th><th>Industry</th></tr></thead>
          <tbody>
            {(companies.data?.data || []).map((c: any) => (
              <tr key={c.id} className="border-t border-slate-100"><td className="p-2">{c.name}</td><td>{c.domain}</td><td>{c.industry}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
