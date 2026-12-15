import Link from "next/link";

/** Pestañas por URL (?tab=...), utilizables desde páginas de servidor. */
export function Tabs({ base, current, tabs, param = "tab" }: { base: string; current: string; tabs: { key: string; label: string; count?: number }[]; param?: string }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto rounded-2xl bg-navy/5 p-1" role="tablist">
      {tabs.map((t, i) => {
        const active = t.key === current;
        return (
          <Link
            key={t.key}
            href={i === 0 ? base : `${base}?${param}=${t.key}`}
            role="tab"
            aria-selected={active}
            className={`flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold transition ${
              active ? "bg-white text-navy shadow-soft" : "text-navy/55 hover:text-navy"
            }`}
          >
            {t.label}
            {t.count ? <span className={`rounded-full px-1.5 text-[11px] font-bold ${active ? "bg-lime" : "bg-navy/10"}`}>{t.count}</span> : null}
          </Link>
        );
      })}
    </div>
  );
}
