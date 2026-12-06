import type { LucideIcon } from "lucide-react";

/** A calm placeholder for content that isn't there yet, so nothing looks broken. */
export function EmptyState({ icon: Icon, title, body, children }: { icon: LucideIcon; title: string; body?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed bg-card/50 px-6 py-12 text-center">
      <span className="mb-1 grid size-10 place-items-center rounded-full bg-ink-soft text-primary">
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="font-medium">{title}</p>
      {body && <p className="max-w-md text-sm text-muted-foreground">{body}</p>}
      {children}
    </div>
  );
}

/** Shimmering placeholder lines. */
export function SkeletonLines({ lines = 4 }: { lines?: number }) {
  return (
    <div className="flex flex-col gap-2" aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} className="skeleton h-3 rounded" style={{ width: `${92 - ((i * 17) % 35)}%` }} />
      ))}
    </div>
  );
}
