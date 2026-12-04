'use client';

function AlertIcon({ variant }) {
  if (variant === 'error') {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="15" y1="9" x2="9" y2="15" />
        <line x1="9" y1="9" x2="15" y2="15" />
      </svg>
    );
  }

  if (variant === 'warning' || variant === 'info') {
    return (
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="9" />
        <line x1="12" y1="8" x2="12" y2="12" />
        <line x1="12" y1="16" x2="12.01" y2="16" />
      </svg>
    );
  }

  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export default function AlertCard({
  variant = 'success',
  title,
  message,
  inline = false,
  onDismiss,
}) {
  const variantClass = `app-toast-${variant}`;
  const layoutClass = inline ? 'app-toast-inline' : '';

  return (
    <div
      className={`app-toast ${variantClass} ${layoutClass}`.trim()}
      role={variant === 'error' ? 'alert' : 'status'}
    >
      <div className="app-toast-icon" aria-hidden="true">
        <AlertIcon variant={variant} />
      </div>

      <div className="app-toast-body">
        <div className="app-toast-title">{title}</div>
        {message && <div className="app-toast-message">{message}</div>}
      </div>

      {onDismiss && (
        <button
          type="button"
          className="app-toast-close"
          aria-label="Dismiss alert"
          onClick={onDismiss}
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
      )}
    </div>
  );
}
