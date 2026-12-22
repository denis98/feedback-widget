import React, { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { useFeedbackContext } from '../context/FeedbackContext.js';

interface FeedbackZoneProps {
  id: string;
  label: string;
  meta?: Record<string, unknown>;
  children: ReactNode;
}

export function FeedbackZone({ id, label, meta, children }: FeedbackZoneProps) {
  const { registerZone, unregisterZone } = useFeedbackContext();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    registerZone({ id, label, element: el, ...(meta !== undefined && { meta }) });
    return () => unregisterZone(id);
  }, [id, label, meta, registerZone, unregisterZone]);

  // Outline and click while selecting are handled in RegionSelector.
  return (
    <div ref={ref} data-feedback-zone={id} data-feedback-label={label}>
      {children}
    </div>
  );
}
