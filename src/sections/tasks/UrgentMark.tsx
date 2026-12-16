export function UrgentIcon() {
  return (
    <svg className="task-urgent-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M12 7.2v6.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <circle cx="12" cy="16.7" r="1.25" fill="currentColor" />
    </svg>
  )
}

/** Red urgency mark shown on a task that the couple flagged. */
export function UrgentBadge() {
  return (
    <span className="task-urgent">
      <UrgentIcon />
      <span>דחוף</span>
    </span>
  )
}
