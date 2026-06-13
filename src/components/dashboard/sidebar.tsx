const navigationItems = [
  { label: "Visão geral", badge: "Dashboard" },
  { label: "DRE", badge: "Financeiro" },
  { label: "Fluxo de caixa", badge: "Tesouraria" },
  { label: "Contratos", badge: "Rentabilidade" },
  { label: "Exportações", badge: "Auditoria" },
];

export function Sidebar() {
  return (
    <aside className="rounded-[2rem] border border-white/10 bg-slate-950/70 p-5 shadow-lg shadow-black/20 backdrop-blur">
      <div className="flex items-center gap-3 rounded-2xl border border-cyan-400/20 bg-cyan-400/10 p-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-500 text-lg font-semibold text-slate-950">
          CQ
        </div>
        <div>
          <p className="text-sm text-slate-400">Compumaq Finance</p>
          <strong className="text-base font-semibold text-white">Central de relatórios</strong>
        </div>
      </div>

      <nav className="mt-6 space-y-3">
        {navigationItems.map((item, index) => (
          <button
            key={item.label}
            className={`flex w-full items-center justify-between rounded-2xl border px-4 py-3 text-left transition ${
              index === 0
                ? "border-cyan-400/30 bg-cyan-400/10 text-white"
                : "border-white/8 bg-white/4 text-slate-300 hover:border-white/15 hover:bg-white/8"
            }`}
            type="button"
          >
            <span className="font-medium">{item.label}</span>
            <span className="rounded-full bg-slate-950/70 px-3 py-1 text-xs uppercase tracking-[0.2em] text-cyan-200/80">
              {item.badge}
            </span>
          </button>
        ))}
      </nav>

      <div className="mt-6 rounded-[1.5rem] border border-white/8 bg-white/5 p-4">
        <p className="text-sm text-slate-400">Status da integração</p>
        <strong className="mt-2 block text-xl text-white">ERP + BI conectados</strong>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Última sincronização concluída com 12 fontes financeiras e operacionais.
        </p>
      </div>
    </aside>
  );
}