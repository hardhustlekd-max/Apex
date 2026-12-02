import React from 'react';
import { Database, Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { Button } from './Button.js';

export interface LoadDataOverlayCardProps {
  isOpen: boolean;
  isLoading?: boolean;
  disabled?: boolean;
  title?: string;
  onEnableLoadData: () => void;
}

export const LoadDataOverlayCard: React.FC<LoadDataOverlayCardProps> = ({
  isOpen,
  isLoading = false,
  disabled = false,
  title = 'Load Data Switched Off',
  onEnableLoadData,
}) => {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role={isLoading ? 'status' : 'dialog'}
          aria-live="polite"
          aria-label={isLoading ? 'Loading data' : title}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 top-[2.625rem] z-30 bg-theme-overlay flex items-center justify-center p-4 pb-20 lg:pb-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.86, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: -8 }}
            transition={{ type: 'spring', stiffness: 420, damping: 28 }}
            className="bg-theme-glass border border-theme-accent shadow-theme-md rounded-3xl px-7 py-6 flex flex-col items-center gap-3 text-center max-w-xs w-full font-sans"
          >
            <motion.div
              key={isLoading ? 'loading' : 'idle'}
              initial={{ scale: 0.5, rotate: -15 }}
              animate={{ scale: 1, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 460, damping: 22, delay: 0.05 }}
              className={`w-11 h-11 rounded-full flex items-center justify-center ${
                isLoading
                  ? 'bg-theme-primary text-theme-primary-text'
                  : 'bg-theme-primary-subtle text-theme-primary border border-theme-accent'
              }`}
            >
              {isLoading ? (
                <Loader2 className="w-5 h-5 animate-spin stroke-[2.5]" />
              ) : (
                <Database className="w-5 h-5 stroke-[2.25]" />
              )}
            </motion.div>

            <span className="text-base font-bold text-theme-main tracking-[-0.015em] leading-snug">
              {isLoading ? 'Loading Data...' : title}
            </span>

            {!isLoading && (
              <Button
                id="banner-load-data-toggle-btn"
                variant="primary"
                size="sm"
                onClick={onEnableLoadData}
                disabled={disabled}
                className="mt-0.5"
              >
                <span>Load Data ON</span>
              </Button>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
