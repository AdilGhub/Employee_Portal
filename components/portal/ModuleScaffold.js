'use client';

import { Layers } from 'lucide-react';
import { Card, EmptyState, PageHeader, StatusBadge } from '../ui';

export default function ModuleScaffold({
  title,
  subtitle,
  breadcrumbs = [],
  stageLabel = 'Stage 2 Layout Preview',
  plannedCapabilities = [],
}) {
  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        breadcrumbs={breadcrumbs}
        actions={
          <StatusBadge variant="teal" dot>
            {stageLabel}
          </StatusBadge>
        }
      />

      <Card
        title="Module Workspace"
        subtitle="Visual shell prepared under Stage 2 Design System. Database models and workflows will be implemented in the scheduled module stage."
      >
        <EmptyState
          icon={Layers}
          title={`${title} — Ready for Implementation`}
          description={
            plannedCapabilities.length > 0
              ? `Planned capabilities: ${plannedCapabilities.join(' • ')}`
              : 'This module will be connected to MongoDB in its dedicated stage.'
          }
        />
      </Card>
    </div>
  );
}
