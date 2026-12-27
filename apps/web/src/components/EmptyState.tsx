import type { ReactNode } from 'react';
import { Genie, type GeniePose } from './Genie';

interface EmptyStateProps {
  title: string;
  description?: string;
  tone?: 'idle' | 'sorry' | 'happy' | 'thinking' | 'waving';
  pose?: GeniePose;
  action?: ReactNode;
  icon?: ReactNode;
}

export function EmptyState({ title, description, pose = 'idle', action, icon }: EmptyStateProps) {
  return (
    <div className="empty-state">
      {icon ?? <Genie pose={pose} size={84} />}
      <h3>{title}</h3>
      {description && <p>{description}</p>}
      {action}
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', message, onRetry }: { title?: string; message?: string; onRetry?: () => void }) {
  return (
    <div className="empty-state" role="alert">
      <Genie pose="sorry" size={84} />
      <h3>{title}</h3>
      {message && <p>{message}</p>}
      {onRetry && (
        <button type="button" className="btn btn-primary btn-sm" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
