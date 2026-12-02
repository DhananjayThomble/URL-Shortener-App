import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

// Render-only UI shared by public server pages and the interactive dashboard.
/* ---------------- Card ---------------- */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("bg-surface border border-line rounded-[var(--radius)] shadow-[var(--shadow-1)]", className)}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  right,
  className,
}: {
  title: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex items-center gap-[10px] px-4 py-[13px] border-b border-line", className)}>
      <h3 className="text-[14px] font-bold">{title}</h3>
      {right ? <div className="ml-auto flex items-center gap-[5px]">{right}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("p-4", className)} {...props} />;
}

/* ---------------- Chip ---------------- */
const chip = cva(
  "inline-flex items-center gap-[5px] px-2 py-[2px] rounded-full text-[11px] font-semibold whitespace-nowrap",
  {
    variants: {
      tone: {
        default: "bg-surface-3 text-ink-2",
        good: "bg-wash-good text-good",
        warn: "bg-wash-warn text-amber",
        bad: "bg-wash-bad text-bad",
        teal: "bg-wash-teal text-teal",
        accent: "bg-accent-wash text-accent",
      },
    },
    defaultVariants: { tone: "default" },
  },
);

export function Chip({
  tone,
  dot,
  className,
  children,
}: VariantProps<typeof chip> & { dot?: boolean; className?: string; children: React.ReactNode }) {
  return (
    <span className={cn(chip({ tone }), className)}>
      {dot ? <span className="w-[6px] h-[6px] rounded-full bg-current shrink-0" /> : null}
      {children}
    </span>
  );
}

export function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-[10px] font-mono text-[9.5px] tracking-[0.13em] uppercase text-ink-3">
      {children}
      <span className="flex-1 h-px bg-line" />
    </div>
  );
}
