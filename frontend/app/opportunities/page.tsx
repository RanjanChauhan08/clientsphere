"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useRequireAuthRedirect } from "@/lib/api";

export default function OpportunitiesPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);
  const qc = useQueryClient();

  const pipelines = useQuery({ queryKey: ["pipelines"], queryFn: () => api.pipelines.list() });
  const pipeline = pipelines.data?.data?.[0];
  const opportunities = useQuery({ queryKey: ["opportunities"], queryFn: () => api.opportunities.list("?pageSize=200") });

  const transition = useMutation({
    mutationFn: ({ id, stageId }: { id: string; stageId: string }) => api.opportunities.transition(id, stageId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["opportunities"] }),
  });

  const [dragId, setDragId] = useState<string | null>(null);

  if (!pipeline) return <p className="text-sm text-slate-500">Loading pipeline…</p>;

  const oppsByStage: Record<string, any[]> = {};
  for (const stage of pipeline.stages) oppsByStage[stage.id] = [];
  for (const opp of opportunities.data?.data || []) {
    if (oppsByStage[opp.stage_id]) oppsByStage[opp.stage_id].push(opp);
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Pipeline — {pipeline.name}</h1>
      <p className="text-xs text-slate-400">Drag a card to another column to change its stage.</p>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {pipeline.stages.map((stage: any) => (
          <div
            key={stage.id}
            className="min-w-[220px] bg-slate-100 rounded-lg p-2"
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (dragId) transition.mutate({ id: dragId, stageId: stage.id });
            }}
          >
            <div className="text-sm font-medium px-2 py-1 flex justify-between">
              <span>{stage.name}</span>
              <span className="text-slate-400">{oppsByStage[stage.id]?.length || 0}</span>
            </div>
            <div className="space-y-2">
              {(oppsByStage[stage.id] || []).map((opp) => (
                <div
                  key={opp.id}
                  draggable
                  onDragStart={() => setDragId(opp.id)}
                  className="bg-white rounded border border-slate-200 p-2 text-sm shadow-sm cursor-move"
                >
                  <p className="font-medium">{opp.name}</p>
                  <p className="text-slate-500">${Number(opp.amount).toLocaleString()}</p>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
