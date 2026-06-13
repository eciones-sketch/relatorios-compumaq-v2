const summaryItems = [
  { label: "Meta de faturamento", value: "93%" },
  { label: "Inadimplência", value: "2,1%" },
  { label: "Contratos rentáveis", value: "84 de 97" },
];

const reports = [
  {
    title: "DRE consolidada",
    description: "Comparativo mensal por centro de custo e unidade.",
    status: "Atualizado há 5 min",
  },
  {
    title: "Fluxo de caixa projetado",
    description: "Previsão de entradas e saídas para os próximos 90 dias.",
    status: "Sincronizado hoje",
  },
  {
    title: "Rentabilidade por contrato",
    description: "Margem operacional detalhada por cliente e equipamento.",
    status: "Novo insight",
  },
];

export function SummaryPanel() {
  return (
    <aside className="grid gap-6">
      <article className="rounded-[2rem] border border-white/10 bg-white/8 p-6 shadow-lg shadow-black/20 backdrop-blur">
        <p className="text-sm uppercase tracking-[0.3em] text-violet-200/80">Resumo operacional</p>
        <h2 className="mt-2 text-2xl font-semibold text-white">Visão do período</h2>
        <div className="mt-6 space-y-4">
          {summaryItems.map((item) => (
            <div key={item.label} className="rounded-2xl bg-slate-950/60 p-4">
              <p className="text-sm text-slate-400">{item.label}</p>
              <strong className="mt-2 block text-2xl text-white">{item.value}</strong>
            </div>
          ))}
        </div>
      </article>

      <article className="rounded-[2rem] border border-white/10 bg-slate-950/55 p-6 shadow-lg shadow-black/20 backdrop-blur">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="text-sm uppercase tracking-[0.3em] text-cyan-200/80">Relatórios</p>
            <h2 className="mt-2 text-2xl font-semibold text-white">Módulos principais</h2>
          </div>
          <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-xs font-medium text-cyan-200">
            MVP
          </span>
        </div>

        <div className="mt-6 space-y-4">
          {reports.map((report) => (
            <div key={report.title} className="rounded-2xl border border-white/8 bg-white/5 p-4">
              <h3 className="text-lg font-semibold text-white">{report.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">{report.description}</p>
              <p className="mt-4 text-xs uppercase tracking-[0.2em] text-cyan-200/70">{report.status}</p>
            </div>
          ))}
        </div>
      </article>
    </aside>
  );
}