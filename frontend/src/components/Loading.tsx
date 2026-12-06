interface LoadingProps {
  label: string;
  inline?: boolean;
}

export default function Loading({ label, inline = false }: LoadingProps) {
  return (
    <span
      role="status"
      className={inline ? 'inline-flex items-center justify-center gap-2' : 'flex flex-col items-center gap-3 py-8 text-gray-700'}
    >
      <img
        src="/campusstay.svg"
        alt=""
        aria-hidden="true"
        className={`${inline ? 'h-5 w-5' : 'h-10 w-10'} motion-safe:animate-pulse`}
      />
      {label}
    </span>
  );
}
