'use client';

interface DateInputProps {
  label?: string;
  value?: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  error?: string;
  name?: string;
  required?: boolean;
}

export function DateInput({ label, error, ...props }: DateInputProps) {
  return (
    <div className="w-full">
      {label && <label className="block text-sm text-gray-400 mb-1">{label}</label>}
      <input
        type="date"
        className={`w-full bg-gray-800 border border-gray-700 text-white rounded-lg px-3 py-2 text-sm focus:border-blue-500 focus:ring-1 focus:ring-blue-500 focus:outline-none transition-colors [color-scheme:dark] ${
          error ? 'border-red-500' : ''
        }`}
        {...props}
      />
      {error && <p className="mt-1 text-sm text-red-400">{error}</p>}
    </div>
  );
}