const filters = ["Últimos 30 dias", "Todas as unidades", "Todos os contratos"];

export function TopBar() {
  return (
    <div className="flex flex-col gap-4 rounded-[2rem] border border-white/10 bg-white/6 p-5 shadow-lg shadow-black/20 backdrop-blur lg:flex-row lg:items-center lg:justify-between">
      <div>
        <p className="text-sm uppercase tracking-[0.3em] text-cyan-200/80">Workspace financeiro</p>
        <h2 className="mt-2 text-2xl font-semibold text-white">Resumo executivo consolidado</h2>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
        {filters.map((filter) => (
          <button
            key={filter}
            type="button"
            className="rounded-full border border-white/10 bg-slate-950/60 px-4 py-2 text-sm text-slate-200 transition hover:border-cyan-400/30 hover:text-white"
          >
            {filter}
          </button>
        ))}
        <button
          type="button"
          className="rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 px-5 py-2 text-sm font-semibold text-slate-950 transition hover:brightness-110"
        >
          Exportar PDF
        </button>
      </div>
    </div>
  );
}