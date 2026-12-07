'use client';

const VARIANT_MAP = {
  success: 'ds-badge-success',
  warning: 'ds-badge-warning',
  danger: 'ds-badge-danger',
  info: 'ds-badge-info',
  teal: 'ds-badge-teal',
  neutral: '',
};

export default function StatusBadge({
  children,
  variant = 'neutral',
  dot = false,
  className = '',
}) {
  const variantClass = VARIANT_MAP[variant] || '';

  return (
    <span className={`ds-badge ${variantClass} ${className}`.trim()}>
      {dot && <span className="status-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}
