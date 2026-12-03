import { Megaphone } from 'lucide-react';
import React from 'react';

const VARIANT_CLASSES = {
  info: 'bg-primary/10 border-primary/25 text-foreground',
  warning: 'bg-amber-500/10 border-amber-500/30 text-amber-900 dark:text-amber-200',
  success: 'bg-emerald-500/10 border-emerald-500/30 text-emerald-900 dark:text-emerald-200',
};

const AnnouncementBanner = ({ announcement, className = '' }) => {
  if (!announcement?.enabled || (!announcement.title && !announcement.message)) {
    return null;
  }
  const style = VARIANT_CLASSES[announcement.variant] || VARIANT_CLASSES.info;
  return (
    <div className={`rounded-xl border px-4 py-3 flex items-start gap-3 ${style} ${className}`}>
      <Megaphone className="w-4 h-4 mt-0.5 shrink-0 opacity-80" />
      <div className="min-w-0 text-xs sm:text-sm">
        {announcement.title && <span className="font-semibold mr-1.5">{announcement.title}:</span>}
        {announcement.message && <span className="opacity-90">{announcement.message}</span>}
      </div>
    </div>
  );
};

export default AnnouncementBanner;
