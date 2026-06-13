const monthlyPerformance = [
  { month: "Jan", revenue: "74%", expense: "42%" },
  { month: "Fev", revenue: "82%", expense: "48%" },
  { month: "Mar", revenue: "68%", expense: "39%" },
  { month: "Abr", revenue: "91%", expense: "53%" },
  { month: "Mai", revenue: "86%", expense: "46%" },
  { month: "Jun", revenue: "95%", expense: "51%" },
];

export function PerformanceChart() {
  return (
    <article className="rounded-[2rem] border border-white/10 bg-slate-950/55 p-6 shadow-lg shadow-black/20 backdrop-blur">
      <div className="mb-6 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.3em] text-cyan-200/80">Performance semestral</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Receitas x despesas</h2>
        </div>
        <div className="flex flex-wrap gap-3 text-sm text-slate-300">
          <span className="rounded-full bg-emerald-400/15 px-3 py-1 text-emerald-300">Receita</span>
          <span className="rounded-full bg-rose-400/15 px-3 py-1 text-rose-300">Despesa</span>
        </div>
      </div>

      <div className="space-y-5">
        {monthlyPerformance.map((item) => (
          <div key={item.month} className="grid gap-3 md:grid-cols-[72px_1fr] md:items-center">
            <span className="text-sm font-medium text-slate-300">{item.month}</span>
            <div className="space-y-2">
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs uppercase tracking-[0.2em] text-slate-400">
                  <span>Receita</span>
                  <span>{item.revenue}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-400"
                    style={{ width: item.revenue }}
                  />
                </div>
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between text-xs uppercase tracking-[0.2em] text-slate-400">
                  <span>Despesa</span>
                  <span>{item.expense}</span>
                </div>
                <div className="h-3 overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-rose-400 to-amber-300"
                    style={{ width: item.expense }}
                  />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}