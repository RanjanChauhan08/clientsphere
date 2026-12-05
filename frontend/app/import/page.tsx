"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, useRequireAuthRedirect } from "@/lib/api";

export default function ImportPage() {
  const router = useRouter();
  useRequireAuthRedirect(router);
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  const imports = useQuery({ queryKey: ["imports"], queryFn: () => api.imports.list() });
  const upload = useMutation({
    mutationFn: () => api.imports.uploadLeads(file as File),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["imports"] }); setFile(null); setError(null); },
    onError: (err: any) => setError(err.message),
  });

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">Lead import wizard</h1>
      <p className="text-sm text-slate-500">
        Upload a CSV with columns: first_name, last_name, email, phone, company_name, source. Rows are normalized,
        validated, scored, and checked for duplicates by the intelligence service before being imported.
      </p>
      <div className="bg-white border border-slate-200 rounded-lg p-4 flex items-center gap-3">
        <input type="file" accept=".csv" onChange={(e) => setFile(e.target.files?.[0] || null)} className="text-sm" />
        <button disabled={!file} onClick={() => upload.mutate()} className="bg-indigo-600 text-white rounded px-3 py-1.5 text-sm disabled:opacity-50">
          Upload & import
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-slate-500">
            <tr><th className="p-2">File</th><th>Total</th><th>Imported</th><th>Failed</th><th>Duplicates</th><th>When</th></tr>
          </thead>
          <tbody>
            {(imports.data?.data || []).map((imp: any) => (
              <tr key={imp.id} className="border-t border-slate-100">
                <td className="p-2">{imp.filename}</td>
                <td>{imp.total_rows}</td>
                <td className="text-emerald-600">{imp.success_rows}</td>
                <td className="text-red-600">{imp.failed_rows}</td>
                <td className="text-amber-600">{imp.duplicate_rows}</td>
                <td>{new Date(imp.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
