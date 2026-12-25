import { createContext, useContext } from 'react';
import type { FeedbackContextValue } from '../types.js';
import type { ScreenshotEdit } from '../components/ScreenshotAnnotator.js';

export const FeedbackCtx = createContext<FeedbackContextValue | null>(null);

/** Internal: undo state of annotated screenshots, keyed by the annotated image. */
export const EditsCtx = createContext(new Map<string, ScreenshotEdit>());

export function useFeedbackContext(): FeedbackContextValue {
  const ctx = useContext(FeedbackCtx);
  if (!ctx) {
    throw new Error('useFeedbackContext must be used within a FeedbackProvider');
  }
  return ctx;
}
