const activities = [
  {
    title: "Fechamento mensal importado",
    detail: "Dados de junho consolidados com 100% das unidades.",
    time: "há 12 min",
  },
  {
    title: "Alerta de custo operacional",
    detail: "Centro de custo logística acima da meta em 6,8%.",
    time: "há 28 min",
  },
  {
    title: "Exportação enviada para diretoria",
    detail: "Pacote executivo compartilhado em PDF e XLSX.",
    time: "há 1 h",
  },
];

export function ActivityFeed() {
  return (
    <section className="rounded-[2rem] border border-white/10 bg-slate-950/55 p-6 shadow-lg shadow-black/20 backdrop-blur">
      <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="text-sm uppercase tracking-[0.3em] text-cyan-200/80">Atividade recente</p>
          <h2 className="mt-2 text-2xl font-semibold text-white">Eventos e alertas</h2>
        </div>
        <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-xs font-medium text-emerald-300">
          Monitoramento ativo
        </span>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        {activities.map((activity) => (
          <article key={activity.title} className="rounded-2xl border border-white/8 bg-white/5 p-4">
            <p className="text-sm text-slate-400">{activity.time}</p>
            <h3 className="mt-3 text-lg font-semibold text-white">{activity.title}</h3>
            <p className="mt-2 text-sm leading-6 text-slate-300">{activity.detail}</p>
          </article>
        ))}
      </div>
    </section>
  );
}