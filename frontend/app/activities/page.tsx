"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useRequireAuthRedirect } from "@/lib/api";

export default function ActivitiesPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);
  const qc = useQueryClient();
  const [subject, setSubject] = useState("");

  const activities = useQuery({ queryKey: ["activities"], queryFn: () => api.activities.list("?pageSize=50") });
  const create = useMutation({
    mutationFn: () => api.activities.create({ type: "task", subject }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["activities"] }); setSubject(""); },
  });
  const complete = useMutation({ mutationFn: (id: string) => api.activities.complete(id), onSuccess: () => qc.invalidateQueries({ queryKey: ["activities"] }) });

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Activity timeline</h1>
      <form onSubmit={(e) => { e.preventDefault(); create.mutate(); }} className="flex gap-2">
        <input required placeholder="New task subject" className="border rounded px-2 py-1.5 text-sm flex-1" value={subject} onChange={(e) => setSubject(e.target.value)} />
        <button className="bg-indigo-600 text-white rounded px-3 py-1.5 text-sm">Add task</button>
      </form>
      <ul className="space-y-2">
        {(activities.data?.data || []).map((a: any) => (
          <li key={a.id} className="bg-white border border-slate-200 rounded-lg p-3 flex items-center justify-between text-sm">
            <div>
              <p className="font-medium">{a.subject} <span className="text-xs text-slate-400">({a.type})</span></p>
              <p className="text-slate-400 text-xs">{new Date(a.created_at).toLocaleString()}</p>
            </div>
            {a.status !== "completed" ? (
              <button className="text-xs text-emerald-600" onClick={() => complete.mutate(a.id)}>Mark complete</button>
            ) : (
              <span className="text-xs bg-emerald-50 text-emerald-700 rounded px-2 py-0.5">Done</span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
