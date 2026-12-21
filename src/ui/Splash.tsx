import { Logo } from './Logo.tsx'

/** The first screen while the app loads: the mark on a dark field, like the home-screen icon. */
export function Splash({ label }: { label: string }) {
  return (
    <div className="splash" role="status">
      <Logo className="logo logo-splash" />
      <p className="splash-title">תכנון חתונה</p>
      <p className="splash-label">{label}</p>
    </div>
  )
}
