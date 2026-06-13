const metrics = [
  {
    label: "Receita líquida",
    value: "R$ 482.900",
    change: "+12,4%",
    tone: "text-emerald-400",
  },
  {
    label: "Despesas operacionais",
    value: "R$ 128.300",
    change: "-4,1%",
    tone: "text-sky-400",
  },
  {
    label: "Margem consolidada",
    value: "26,8%",
    change: "+2,3 p.p.",
    tone: "text-violet-400",
  },
  {
    label: "Fluxo de caixa",
    value: "R$ 96.700",
    change: "+8,9%",
    tone: "text-amber-400",
  },
];

export function KpiGrid() {
  return (
    <section className="grid gap-4 md:grid-cols-2 2xl:grid-cols-4">
      {metrics.map((metric) => (
        <article
          key={metric.label}
          className="rounded-[1.75rem] border border-white/10 bg-slate-950/55 p-5 shadow-lg shadow-black/20 backdrop-blur"
        >
          <p className="text-sm text-slate-400">{metric.label}</p>
          <div className="mt-4 flex items-end justify-between gap-4">
            <strong className="text-3xl font-semibold tracking-tight text-white">{metric.value}</strong>
            <span className={`text-sm font-semibold ${metric.tone}`}>{metric.change}</span>
          </div>
        </article>
      ))}
    </section>
  );
}