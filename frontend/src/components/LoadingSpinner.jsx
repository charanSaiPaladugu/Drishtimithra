export function LoadingSpinner({ label = 'Processing...', size = 'md' }) {
  const sizeClass =
    size === 'sm' ? 'h-4 w-4 border-2' : size === 'lg' ? 'h-10 w-10 border-[3px]' : 'h-6 w-6 border-2';

  return (
    <div className="inline-flex items-center gap-2.5">
      <span
        className={`${sizeClass} inline-block animate-spin rounded-full border-indigo-500 border-t-transparent dark:border-indigo-400 dark:border-t-transparent`}
        aria-hidden="true"
      />
      {label && <span className="text-sm font-medium text-slate-600 dark:text-slate-300">{label}</span>}
    </div>
  );
}
