import React from 'react';
import { Star } from 'lucide-react';

export interface FavoriteStarButtonProps {
  isFavorite: boolean;
  onToggle: () => void;
  label?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export const FavoriteStarButton: React.FC<FavoriteStarButtonProps> = ({
  isFavorite,
  onToggle,
  label,
  size = 'sm',
  className = '',
}) => {
  const sizeClasses =
    size === 'xs'
      ? 'w-6 h-6'
      : size === 'md'
      ? 'w-8 h-8'
      : 'w-7 h-7';

  const iconClasses =
    size === 'xs'
      ? 'w-3.5 h-3.5'
      : size === 'md'
      ? 'w-4 h-4'
      : 'w-3.5 h-3.5';

  const actionText = label
    ? isFavorite
      ? `Remove ${label} from favorite leagues`
      : `Add ${label} to favorite leagues`
    : isFavorite
    ? 'Remove from favorite leagues'
    : 'Add to favorite leagues';

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.stopPropagation();
        }
      }}
      aria-pressed={isFavorite}
      aria-label={actionText}
      title={actionText}
      className={`${sizeClasses} rounded-full inline-flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-theme-accent ${
        isFavorite
          ? 'text-amber-400 hover:bg-amber-400/15'
          : 'text-theme-dim hover:text-amber-400 hover:bg-theme-subtle'
      } ${className}`}
    >
      <Star
        className={`${iconClasses} transition-transform duration-150 ${
          isFavorite ? 'fill-amber-400 text-amber-400 scale-105' : ''
        }`}
      />
    </button>
  );
};
