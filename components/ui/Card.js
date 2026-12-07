'use client';

export function Card({ title, subtitle, actions, children, className = '' }) {
  return (
    <section className={`card ${className}`.trim()}>
      {(title || actions) && (
        <div className="card-title-row">
          <div>
            {title && <h2>{title}</h2>}
            {subtitle && <p className="card-caption">{subtitle}</p>}
          </div>
          {actions && <div className="ds-page-actions">{actions}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function StatCard({ label, value, meta, icon: Icon, accent = 'primary' }) {
  const iconClass = accent === 'teal' ? 'ds-stat-icon ds-stat-icon-teal' : 'ds-stat-icon';

  return (
    <div className="ds-stat-card">
      <div>
        <div className="ds-stat-label">{label}</div>
        <div className="ds-stat-value">{value}</div>
        {meta && <div className="ds-stat-meta">{meta}</div>}
      </div>
      {Icon && (
        <div className={iconClass} aria-hidden="true">
          <Icon size={18} />
        </div>
      )}
    </div>
  );
}
