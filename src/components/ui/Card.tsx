interface CardProps {
  title?: string;
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'danger' | 'warning' | 'info';
  className?: string;
}

const variantStyles: Record<string, string> = {
  default: 'border-gray-800',
  success: 'border-l-4 border-emerald-500 border-t-gray-800 border-r-gray-800 border-b-gray-800',
  danger: 'border-l-4 border-red-500 border-t-gray-800 border-r-gray-800 border-b-gray-800',
  warning: 'border-l-4 border-amber-500 border-t-gray-800 border-r-gray-800 border-b-gray-800',
  info: 'border-l-4 border-blue-500 border-t-gray-800 border-r-gray-800 border-b-gray-800',
};

export function Card({ title, children, variant = 'default', className = '' }: CardProps) {
  return (
    <div className={`bg-gray-900 border rounded-xl p-6 ${variantStyles[variant]} ${className}`}>
      {title && <h3 className="text-lg font-semibold text-white mb-4">{title}</h3>}
      {children}
    </div>
  );
}