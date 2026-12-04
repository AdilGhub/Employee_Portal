'use client';

import { toast as sonnerToast } from 'sonner';
import AlertCard from './AlertCard';

export const toast = {
  success(message, title = 'Success') {
    return sonnerToast.custom((id) => (
      <AlertCard
        variant="success"
        title={title}
        message={message}
        onDismiss={() => sonnerToast.dismiss(id)}
      />
    ));
  },
  error(message, title = 'Error') {
    return sonnerToast.custom((id) => (
      <AlertCard
        variant="error"
        title={title}
        message={message}
        onDismiss={() => sonnerToast.dismiss(id)}
      />
    ));
  },
  info(message, title = 'Info') {
    return sonnerToast.custom((id) => (
      <AlertCard
        variant="info"
        title={title}
        message={message}
        onDismiss={() => sonnerToast.dismiss(id)}
      />
    ));
  },
  warning(message, title = 'Warning') {
    return sonnerToast.custom((id) => (
      <AlertCard
        variant="warning"
        title={title}
        message={message}
        onDismiss={() => sonnerToast.dismiss(id)}
      />
    ));
  },
};
