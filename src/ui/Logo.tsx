/**
 * The app mark: two interlocking rings, one with a small diamond and one traced like a circuit,
 * for a wedding planned with technology. Drawn in currentColor so it fits any background.
 */
export function Logo({ className = 'logo' }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 100" fill="none" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="36" cy="58" r="20" stroke="currentColor" strokeWidth="2.6" />
      <circle cx="56" cy="58" r="20" stroke="currentColor" strokeWidth="2.6" />
      <path d="M36 38 L32.5 33.5 L36 28 L39.5 33.5 Z" fill="currentColor" />
      <path d="M76 58 H82 V68" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="82" cy="70.5" r="2.2" fill="currentColor" />
      <circle cx="70.1" cy="72.1" r="2" fill="currentColor" />
      <circle cx="70.1" cy="43.9" r="2" fill="currentColor" />
      <circle cx="56" cy="78" r="2" fill="currentColor" />
    </svg>
  )
}
