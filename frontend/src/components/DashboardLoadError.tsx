export default function DashboardLoadError({ sections, retry }: { sections: string[]; retry: () => void }) {
  if (!sections.length) return null;
  return (
    <div className="my-4 flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-red-900">
      <p role="alert">Could not load {sections.join(', ')}.</p>
      <button type="button" onClick={retry} className="font-semibold underline">Retry</button>
    </div>
  );
}
