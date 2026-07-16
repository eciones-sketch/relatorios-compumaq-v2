type BadgeProps = {
  children: React.ReactNode;
  tone?: "default" | "accent" | "success" | "warning";
  className?: string;
};

const toneClasses = {
  default: "border-white/10 bg-white/6 text-slate-200",
  accent: "border-cyan-400/30 bg-cyan-400/10 text-cyan-200",
  success: "border-emerald-400/30 bg-emerald-400/10 text-emerald-300",
  warning: "border-amber-400/30 bg-amber-400/10 text-amber-200",
};

export function Badge({ children, tone = "default", className = "" }: BadgeProps) {
  return (
    <span
      className={`inline-flex w-fit items-center rounded-full border px-3 py-1 text-xs font-medium uppercase tracking-[0.22em] ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}