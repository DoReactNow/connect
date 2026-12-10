export function Logo({ size = 32, withName = true }: { size?: number; withName?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg role="img" aria-label="JD Connect" width={size} height={size} viewBox="0 0 32 32" className="block shrink-0">
        <rect width="32" height="32" rx="9" className="fill-brand" />
        <path d="M21.5 10.2A8 8 0 1 0 21.5 21.8" fill="none" className="stroke-on-brand" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="22.2" cy="16" r="2.2" fill="#FFB38A" />
      </svg>
      {withName && <span className="text-[20px] font-extrabold tracking-tight text-text">JD Connect</span>}
    </span>
  );
}
