export function LoadingSpinner({ label = 'Processing...', size = 'md' }) {
  const sizeClass =
    size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-11 w-11' : 'h-6 w-6';
  const borderClass = size === 'lg' ? 'border-[2.5px]' : 'border-2';

  return (
    <div className="inline-flex items-center gap-3">
      <span
        className={`relative inline-flex items-center justify-center ${sizeClass}`}
        style={{ perspective: '260px', transformStyle: 'preserve-3d' }}
        aria-hidden="true"
      >
        <span
          className={`absolute inset-0 rounded-full ${borderClass} border-indigo-300 border-t-transparent dark:border-indigo-300 dark:border-t-transparent gyro-ring-1`}
        />
        <span
          className={`absolute inset-0 rounded-full ${borderClass} border-teal-200/90 border-b-transparent dark:border-teal-300/80 dark:border-b-transparent gyro-ring-2`}
        />
        <span
          className={`absolute inset-0.5 rounded-full ${borderClass} border-pink-300/90 border-l-transparent dark:border-pink-300/80 dark:border-l-transparent gyro-ring-3`}
        />
      </span>
      {label && <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>}
    </div>
  );
}
