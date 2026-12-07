'use client';

import { AlertTriangle, Inbox } from 'lucide-react';
import Button from './Button';

export function LoadingSkeleton({ rows = 3, height = 18 }) {
  return (
    <div style={{ display: 'grid', gap: '0.75rem' }} aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="ds-skeleton"
          style={{ height: `${height}px`, width: i === rows - 1 ? '72%' : '100%' }}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  icon: Icon = Inbox,
  title = 'No records found',
  description = 'There is no data to display right now.',
  action = null,
}) {
  return (
    <div className="ds-empty-state">
      <div className="ds-empty-icon" aria-hidden="true">
        <Icon size={20} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function ErrorState({
  title = 'Unable to load data',
  message = 'Something went wrong while fetching this view.',
  onRetry = null,
}) {
  return (
    <div className="ds-empty-state" role="alert">
      <div
        className="ds-empty-icon"
        style={{ background: 'var(--danger-bg)', color: 'var(--danger-text)' }}
        aria-hidden="true"
      >
        <AlertTriangle size={20} />
      </div>
      <h3>{title}</h3>
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          Try Again
        </Button>
      )}
    </div>
  );
}
