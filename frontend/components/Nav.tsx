"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { setToken } from "@/lib/api";

const LINKS = [
  { href: "/", label: "Dashboard" },
  { href: "/leads", label: "Leads" },
  { href: "/contacts", label: "Contacts" },
  { href: "/companies", label: "Companies" },
  { href: "/opportunities", label: "Pipeline" },
  { href: "/activities", label: "Activities" },
  { href: "/import", label: "Import" },
];

export default function Nav() {
  const pathname = usePathname();
  const router = useRouter();
  return (
    <nav className="bg-white border-b border-slate-200">
      <div className="max-w-6xl mx-auto px-4 flex items-center justify-between h-14">
        <div className="flex items-center gap-6">
          <span className="font-semibold text-indigo-600">ClientSphere</span>
          <div className="flex gap-4 text-sm">
            {LINKS.map((l) => (
              <Link key={l.href} href={l.href} className={pathname === l.href ? "text-indigo-600 font-medium" : "text-slate-600 hover:text-slate-900"}>
                {l.label}
              </Link>
            ))}
          </div>
        </div>
        <button
          className="text-sm text-slate-500 hover:text-slate-800"
          onClick={() => {
            setToken(null);
            router.push("/login");
          }}
        >
          Log out
        </button>
      </div>
    </nav>
  );
}
