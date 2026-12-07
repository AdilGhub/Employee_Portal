'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

export function Breadcrumbs({ items = [] }) {
  if (!items.length) return null;

  return (
    <nav className="ds-breadcrumbs" aria-label="Breadcrumb">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={item.label} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
            {idx > 0 && <ChevronRight size={13} aria-hidden="true" />}
            {item.href && !isLast ? (
              <Link href={item.href}>{item.label}</Link>
            ) : (
              <span style={isLast ? { color: 'var(--text-primary)', fontWeight: 600 } : undefined}>
                {item.label}
              </span>
            )}
          </span>
        );
      })}
    </nav>
  );
}

export function PageHeader({ title, subtitle, breadcrumbs = [], actions = null }) {
  return (
    <header className="ds-page-header">
      <div>
        <Breadcrumbs items={breadcrumbs} />
        <h1>{title}</h1>
        {subtitle && <p className="subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="ds-page-actions">{actions}</div>}
    </header>
  );
}
