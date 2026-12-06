"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

const LINKS = [
  { href: "/deals", label: "Deals" },
  { href: "/fund", label: "Fund" },
  { href: "/activity", label: "Activity" },
];

export function NavLinks() {
  const path = usePathname();
  return (
    <>
      {LINKS.map((l) => {
        const active = path === l.href || path.startsWith(`${l.href}/`);
        return (
          <Link
            key={l.href}
            href={l.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-md px-2.5 py-1.5 transition-colors",
              active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
            )}
          >
            {l.label}
          </Link>
        );
      })}
    </>
  );
}

export function LogoMark({ className }: { className?: string }) {
  return (
    <span className={cn("inline-grid size-7 place-items-center rounded-lg bg-primary text-primary-foreground shadow-sm", className)} aria-hidden>
      <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M7 4h7a5 5 0 0 1 5 5v6a5 5 0 0 1-5 5H7z" />
        <path d="M10.5 12l2 2 3.5-4" />
      </svg>
    </span>
  );
}
