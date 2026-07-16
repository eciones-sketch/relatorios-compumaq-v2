'use client';

interface Column {
  key: string;
  label: string;
  align?: 'left' | 'center' | 'right';
  render?: (value: unknown, row: Record<string, unknown>) => React.ReactNode;
}

interface DataTableProps {
  columns: Column[];
  data: Record<string, unknown>[];
  loading?: boolean;
  emptyMessage?: string;
  compact?: boolean;
}

function Skeleton() {
  return (
    <div className="space-y-3">
      {[...Array(5)].map((_, i) => (
        <div key={i} className="h-12 bg-gray-800 animate-pulse rounded-lg" />
      ))}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <span className="text-4xl mb-3">ðŸ“­</span>
      <p className="text-gray-400">{message}</p>
    </div>
  );
}

export function DataTable({ columns, data, loading = false, emptyMessage = 'Nenhum registro encontrado.', compact = false }: DataTableProps) {
  if (loading) return <Skeleton />;
  if (data.length === 0) return <EmptyState message={emptyMessage} />;

  const getValue = (row: Record<string, unknown>, col: Column) => {
    const val = row[col.key];
    if (col.render) return col.render(val, row);
    return String(val ?? '');
  };

  const alignClass = (align?: string) => {
    if (align === 'center') return 'text-center';
    if (align === 'right') return 'text-right';
    return 'text-left';
  };

  return (
    <>
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="bg-gray-800">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={`${compact ? 'px-2 py-1 text-[10px]' : 'px-4 py-3 text-xs'} font-medium text-gray-400 uppercase tracking-wider whitespace-nowrap ${alignClass(col.align)}`}
                >
                  {col.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.map((row, i) => (
              <tr key={i} className="border-b border-gray-800 hover:bg-gray-800/50 transition-colors">
                {columns.map((col) => (
                  <td
                    key={col.key}
                    className={`${compact ? 'px-2 py-1 text-[11px]' : 'px-4 py-3 text-sm'} text-gray-300 ${alignClass(col.align)}`}
                  >
                    {getValue(row, col)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="md:hidden space-y-3">
        {data.map((row, i) => (
          <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-4 space-y-2">
            {columns.map((col) => (
              <div key={col.key} className="flex justify-between items-start">
                <span className="text-xs text-gray-500 uppercase">{col.label}</span>
                <span className="text-sm text-white text-right">{getValue(row, col)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </>
  );
}