import { ActivityFeed } from "@/components/dashboard/activity-feed";
import { KpiGrid } from "@/components/dashboard/kpi-grid";
import { PerformanceChart } from "@/components/dashboard/performance-chart";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SummaryPanel } from "@/components/dashboard/summary-panel";
import { TopBar } from "@/components/dashboard/top-bar";

const highlights = [
  "Indicadores em tempo real para diretoria financeira.",
  "Filtros por período, unidade, contrato e categoria.",
  "Exportação pronta para auditoria e apresentações executivas.",
];

export default function Home() {
  return (
    <main className="min-h-screen bg-[radial-gradient(circle_at_top,_#1f3b73_0%,_#081122_45%,_#04070d_100%)] text-white">
      <section className="mx-auto flex min-h-screen w-full max-w-7xl flex-col px-6 py-8 lg:px-10">
        <header className="mb-8 flex flex-col gap-6 rounded-[2rem] border border-white/10 bg-white/6 p-6 shadow-2xl shadow-sky-950/30 backdrop-blur md:flex-row md:items-center md:justify-between">
          <div className="space-y-4">
            <span className="inline-flex w-fit rounded-full border border-cyan-400/30 bg-cyan-400/10 px-4 py-1 text-sm font-medium text-cyan-200">
              Relatórios financeiros · Compumaq
            </span>
            <div className="space-y-3">
              <h1 className="max-w-3xl text-4xl font-semibold tracking-tight text-white md:text-5xl">
                Painel executivo para acompanhar resultados, caixa e rentabilidade.
              </h1>
              <p className="max-w-2xl text-base leading-7 text-slate-300 md:text-lg">
                Estrutura inicial de um sistema moderno de relatórios financeiros com foco em leitura rápida, indicadores estratégicos e navegação responsiva.
              </p>
            </div>
          </div>

          <div className="grid gap-3 rounded-[1.5rem] border border-white/10 bg-slate-950/60 p-4 text-sm text-slate-200 sm:grid-cols-3 md:min-w-[360px] md:grid-cols-1 xl:grid-cols-3">
            {highlights.map((item) => (
              <div key={item} className="rounded-2xl border border-white/8 bg-white/5 p-4">
                <div className="mb-3 h-2 w-12 rounded-full bg-gradient-to-r from-cyan-400 to-violet-400" />
                <p className="leading-6">{item}</p>
              </div>
            ))}
          </div>
        </header>

        <TopBar />

        <section className="mt-6 grid flex-1 gap-6 xl:grid-cols-[280px_1fr]">
          <Sidebar />

          <div className="space-y-6">
            <KpiGrid />

            <section className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
              <PerformanceChart />
              <SummaryPanel />
            </section>

            <ActivityFeed />
          </div>
        </section>
      </section>
    </main>
  );
}
