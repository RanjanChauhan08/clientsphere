"use client";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { api, useRequireAuthRedirect } from "@/lib/api";

function StatCard({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="text-2xl font-semibold mt-1">{value}</p>
    </div>
  );
}

export default function DashboardPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);

  const leads = useQuery({ queryKey: ["leads", "dashboard"], queryFn: () => api.leads.list("?pageSize=100") });
  const opportunities = useQuery({ queryKey: ["opportunities", "dashboard"], queryFn: () => api.opportunities.list("?pageSize=100") });

  const openOpps = (opportunities.data?.data || []).filter((o: any) => o.status === "open");
  const pipelineValue = openOpps.reduce((sum: number, o: any) => sum + Number(o.amount), 0);
  const wonOpps = (opportunities.data?.data || []).filter((o: any) => o.status === "won");

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Sales Dashboard</h1>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard label="Total leads" value={leads.data?.pagination?.total ?? "—"} />
        <StatCard label="Open opportunities" value={openOpps.length} />
        <StatCard label="Open pipeline value" value={`$${pipelineValue.toLocaleString()}`} />
        <StatCard label="Closed won" value={wonOpps.length} />
      </div>
      <div className="bg-white border border-slate-200 rounded-lg p-4">
        <h2 className="font-medium mb-3">Highest-priority leads</h2>
        <table className="w-full text-sm">
          <thead className="text-left text-slate-500">
            <tr><th className="py-1">Name</th><th>Email</th><th>Score</th><th>Status</th></tr>
          </thead>
          <tbody>
            {(leads.data?.data || []).slice(0, 8).map((l: any) => (
              <tr key={l.id} className="border-t border-slate-100">
                <td className="py-1">{l.first_name} {l.last_name}</td>
                <td>{l.email}</td>
                <td>{l.score ?? 0}</td>
                <td><span className="text-xs bg-slate-100 rounded px-2 py-0.5">{l.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
