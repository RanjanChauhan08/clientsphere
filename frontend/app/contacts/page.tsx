"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useRequireAuthRedirect } from "@/lib/api";

export default function ContactsPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);
  const qc = useQueryClient();
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "" });
  const [error, setError] = useState<string | null>(null);

  const contacts = useQuery({ queryKey: ["contacts"], queryFn: () => api.contacts.list("?pageSize=50") });
  const create = useMutation({
    mutationFn: () => api.contacts.create(form),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["contacts"] }); setForm({ firstName: "", lastName: "", email: "" }); setError(null); },
    onError: (err: any) => setError(err.message),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Contacts</h1>
      <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 md:grid-cols-4 gap-2 items-end">
        <input required placeholder="First name" className="border rounded px-2 py-1.5 text-sm" value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
        <input placeholder="Last name" className="border rounded px-2 py-1.5 text-sm" value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
        <input placeholder="Email" className="border rounded px-2 py-1.5 text-sm" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        <button className="bg-indigo-600 text-white rounded px-3 py-1.5 text-sm">Add contact</button>
      </form>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500"><tr><th className="p-2">Name</th><th>Email</th><th>Phone</th></tr></thead>
          <tbody>
            {(contacts.data?.data || []).map((c: any) => (
              <tr key={c.id} className="border-t border-slate-100"><td className="p-2">{c.first_name} {c.last_name}</td><td>{c.email}</td><td>{c.phone}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
