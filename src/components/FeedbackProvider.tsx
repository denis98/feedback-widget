import React, { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import type { ReactNode } from 'react';
import { EditsCtx, FeedbackCtx } from '../context/FeedbackContext.js';
import type { ScreenshotEdit } from './ScreenshotAnnotator.js';
import type {
  FeedbackProviderConfig,
  FeedbackContextValue,
  CaptureIssue,
  ResolvedConfig,
  ZoneRegistration,
  ZoneInfo,
  WidgetPhase,
} from '../types.js';
import { FeedbackWidget } from './FeedbackWidget.js';
import { ShadowHost } from './ShadowHost.js';
import { startAutoDiscovery } from './AutoDiscovery.js';
import {
  captureScreenshot,
  captureFullPage,
  isScreenCaptureSupported,
  prepareScreenCapture,
  releaseScreenCapture,
  resolveTargetElement,
} from '../utils/screenshot.js';
import { resolveMessages } from '../i18n.js';
import { getDiagnostics, startDiagnostics } from '../utils/diagnostics.js';
import { flushQueue, isQueueSupported } from '../utils/offline-queue.js';
import { submitWithRetry } from '../utils/retry.js';
import type { DiagnosticEntry } from '../utils/diagnostics.js';
import { isDarkTheme, resolveColors } from '../theme.js';
import type { FeedbackType, FeedbackTypeOption, ClipRect, FeedbackField } from '../types.js';

interface FeedbackProviderProps extends FeedbackProviderConfig {
  children: ReactNode;
}

// Shared instances: a fresh `{}` / `[]` per render would defeat every memo below.
const NO_CUSTOM: Record<string, unknown> = {};
const NO_FIELDS: FeedbackField[] = [];
const DEFAULT_TYPES: FeedbackType[] = ['bug', 'feature', 'general'];

export function FeedbackProvider({
  children,
  webhookUrl,
  projectId = 'default',
  user = null,
  custom = NO_CUSTOM,
  types = DEFAULT_TYPES,
  retry,
  selectionMode = 'hybrid',
  autoDiscovery = true,
  screenshot = false,
  screenshotCursor = false,
  mask,
  captureUi = 'simple',
  collectContact = false,
  fields = NO_FIELDS,
  position = 'bottom-right',
  theme = 'auto',
  colors,
  darkColors,
  locale = 'en',
  messages,
  showType = true,
  showUrl = true,
  onSuccess,
  onError,
  secret,
  diagnostics = true,
  offlineQueue = true,
  shadowDom = true,
  beforeSend,
  trigger,
}: FeedbackProviderProps) {
  const [zones, setZones] = useState<Map<string, ZoneRegistration>>(new Map());
  const [phase, setPhase] = useState<WidgetPhase>('idle');
  const [selectedZone, setSelectedZone] = useState<ZoneInfo | null>(null);

  // Draft lives here (not in the modal) so it survives the modal unmounting
  // during capture and SPA page navigation between captures.
  const firstType =
    (types[0] && (typeof types[0] === 'string' ? types[0] : types[0].id)) ?? 'general';
  // Only the submitter's choice is stored, so a changed `types` prop applies.
  const [pickedType, setDraftType] = useState<FeedbackType | null>(null);
  const draftType = pickedType ?? firstType;
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDescription, setDraftDescription] = useState('');
  const [screenshots, setScreenshots] = useState<string[]>([]);
  // URL of the page the feedback is about, captured when the widget opens so it
  // survives SPA navigation between opening and submitting.
  const [pageUrl, setPageUrl] = useState('');
  // Diagnostics: recorded while mounted, snapshotted when the widget opens.
  useEffect(() => (diagnostics ? startDiagnostics() : undefined), [diagnostics]);
  const [diagnosticsSnapshot, setDiagnosticsSnapshot] = useState<DiagnosticEntry[]>([]);
  const beginSession = useCallback(() => {
    if (typeof window !== 'undefined') setPageUrl(window.location.href);
    setDiagnosticsSnapshot(diagnostics ? getDiagnostics() : []);
  }, [diagnostics]);

  // Offline queue: deliver what an earlier session could not send.
  const callbacks = useRef({ onSuccess, onError });
  callbacks.current = { onSuccess, onError };
  useEffect(() => {
    if (!offlineQueue || !isQueueSupported()) return;
    const flush = () => {
      if (document.visibilityState === 'hidden') return;
      flushQueue(
        webhookUrl,
        // Nobody is waiting here: give a slow upload more time than the form does.
        (p) =>
          submitWithRetry(p, webhookUrl, { maxRetries: 0, timeout: 120000 }, undefined, secret),
        (r) => callbacks.current.onSuccess?.(r),
        (e) => callbacks.current.onError?.(e),
      ).catch((err: unknown) => console.warn('[feedback-widget] Offline queue failed:', err));
    };
    flush();
    // Back online, or back to the tab (covers a server that was down).
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, [offlineQueue, webhookUrl, secret]);

  // Opt-in Screen Capture. Browsers must not remember this permission, so the
  // share stays open across feedbacks (one prompt per page load) and ends when
  // the option is switched off or the provider unmounts.
  const [pixelPerfect, setPixelPerfect] = useState(false);
  useEffect(() => (pixelPerfect ? releaseScreenCapture : undefined), [pixelPerfect]);

  const resolvedMessages = useMemo(() => resolveMessages(locale, messages), [locale, messages]);

  // Flexible form schema: optional contact fields (sugar) + app-defined fields.
  const resolvedFields = useMemo<FeedbackField[]>(() => {
    const contact: FeedbackField[] = collectContact
      ? [
          {
            name: 'name',
            label: resolvedMessages.form.nameLabel,
            type: 'text',
            mapTo: 'name',
            placeholder: resolvedMessages.form.namePlaceholder,
            defaultValue: user?.name ?? '',
          },
          {
            name: 'email',
            label: resolvedMessages.form.emailLabel,
            type: 'email',
            mapTo: 'email',
            placeholder: resolvedMessages.form.emailPlaceholder,
            defaultValue: user?.email ?? '',
          },
        ]
      : [];
    return [...contact, ...fields];
  }, [collectContact, fields, user, resolvedMessages]);

  // Only edits are stored, so defaults that arrive later (e.g. `user` after
  // login) still prefill the form.
  const [editedFields, setEditedFields] = useState<Record<string, string>>({});
  const fieldValues = useMemo(() => {
    const v = { ...editedFields };
    for (const f of resolvedFields) v[f.name] ??= f.defaultValue ?? '';
    return v;
  }, [editedFields, resolvedFields]);
  const setFieldValue = useCallback((name: string, value: string) => {
    setEditedFields((prev) => ({ ...prev, [name]: value }));
  }, []);

  // Always-current zones map for capture invoked from event handlers.
  const zonesRef = useRef(zones);
  useEffect(() => {
    zonesRef.current = zones;
  }, [zones]);

  const registerZone = useCallback((zone: ZoneRegistration) => {
    setZones((prev) => {
      const next = new Map(prev);
      next.set(zone.id, zone);
      return next;
    });
  }, []);

  const unregisterZone = useCallback((id: string) => {
    setZones((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  // Auto-discovery via MutationObserver
  useEffect(() => {
    if (!autoDiscovery) return;
    // A <FeedbackZone> is found here too: keep its own registration (with meta).
    const registerFound = (zone: ZoneRegistration) =>
      setZones((prev) =>
        prev.get(zone.id)?.element === zone.element ? prev : new Map(prev).set(zone.id, zone),
      );
    return startAutoDiscovery(document, registerFound, unregisterZone);
  }, [autoDiscovery, unregisterZone]);

  // What the dialog has to say about the last capture.
  const [captureIssue, setCaptureIssue] = useState<CaptureIssue | null>(null);
  // The capture under way. Aborted when cancelled: whatever it still delivers is dropped.
  const capture = useRef<AbortController | null>(null);

  // Takes an image, appends it and opens the form.
  const runCapture = useCallback(
    async (take: (signal: AbortSignal, onPartial: () => void) => Promise<string>) => {
      capture.current?.abort();
      const { signal } = (capture.current = new AbortController());
      let issue: CaptureIssue | null = null;
      setCaptureIssue(null);
      setPhase('capturing');
      try {
        const data = await take(signal, () => (issue = 'partial'));
        if (signal.aborted) return;
        setScreenshots((prev) => [...prev, data]);
      } catch (err) {
        if (signal.aborted) return;
        console.warn('[feedback-widget] Screenshot failed:', err);
        issue = 'failed';
      }
      setCaptureIssue(issue);
      setPhase('form');
    },
    [],
  );

  // Captures a screenshot for the given selection (or full page) and appends it,
  // then opens the form. Invoked from click handlers so getDisplayMedia keeps
  // its required user activation.
  const confirmSelection = useCallback(
    async (zone?: ZoneInfo | null, clip?: ClipRect) => {
      if (zone !== undefined) setSelectedZone(zone);
      const effectiveZone = zone === undefined ? selectedZone : zone;

      if (!screenshot) {
        setPhase('form');
        return;
      }

      await runCapture((signal) => {
        // A clip (free region) takes priority over resolving the zone's element.
        const targetEl = clip
          ? undefined
          : effectiveZone
            ? resolveTargetElement(effectiveZone.id, effectiveZone.cssPath, zonesRef.current)
            : undefined;
        return captureScreenshot({
          ...(clip !== undefined && { clip }),
          ...(targetEl !== undefined && { targetEl }),
          cursor: screenshotCursor,
          pixelPerfect,
          ...(mask && { mask }),
          signal,
        });
      });
    },
    [selectedZone, screenshot, screenshotCursor, pixelPerfect, mask, runCapture],
  );

  // Whole page, beyond the viewport (DOM render; the share prompt is not needed).
  const captureWholePage = useCallback(async () => {
    setSelectedZone(null);
    await runCapture((signal, onPartial) =>
      captureFullPage({ cursor: screenshotCursor, ...(mask && { mask }), signal, onPartial }),
    );
  }, [screenshotCursor, mask, runCapture]);

  const openWidget = useCallback(() => {
    // Capture the page URL (and diagnostics) at the start of the feedback
    // session, before any SPA navigation can change window.location.
    beginSession();
    // Skip selection phase when there's nothing to select.
    if (selectionMode === 'none') {
      void confirmSelection(null);
    } else {
      setSelectedZone(null);
      setPhase('selecting');
    }
  }, [selectionMode, confirmSelection, beginSession]);

  // ── Timer: countdown, then a whole-viewport capture without another click ──
  const [timerSeconds, setTimerSeconds] = useState(3);
  const [countdown, setCountdown] = useState(0);
  // Where cancelling the countdown leads back to.
  const timerOrigin = useRef<'idle' | 'selecting' | 'form'>('selecting');
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  const startTimer = useCallback(async () => {
    const from = phaseRef.current;
    if (from === 'countdown' || from === 'capturing') return;
    timerOrigin.current = from === 'idle' ? 'idle' : from === 'form' ? 'form' : 'selecting';
    if (from === 'idle') beginSession();
    // The capture at the end of the countdown has no user activation: ask for
    // the screen share now, while the click still counts. Denied → DOM render.
    if (pixelPerfect && isScreenCaptureSupported()) {
      await prepareScreenCapture(screenshotCursor).catch(() => undefined);
    }
    setSelectedZone(null);
    setCountdown(timerSeconds);
    setPhase('countdown');
  }, [beginSession, pixelPerfect, screenshotCursor, timerSeconds]);

  // Read through a ref: as a dependency, a re-render of the host with e.g. an
  // inline `mask` array would restart the running second over and over.
  const confirmRef = useRef(confirmSelection);
  confirmRef.current = confirmSelection;
  useEffect(() => {
    if (phase !== 'countdown') return;
    if (countdown <= 0) {
      void confirmRef.current(null);
      return;
    }
    const t = setTimeout(() => setCountdown((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [phase, countdown]);

  // "Add image": keep the draft + collected screenshots, go capture another.
  const addAnotherScreenshot = useCallback(() => {
    if (selectionMode === 'none') {
      void confirmSelection(null);
      return;
    }
    setSelectedZone(null);
    setPhase('selecting');
  }, [selectionMode, confirmSelection]);

  // Open the form straight away, no screenshot captured.
  const skipSelection = useCallback(() => {
    beginSession();
    setSelectedZone(null);
    setPhase('form');
  }, [beginSession]);

  const updateScreenshotAt = useCallback((index: number, dataUrl: string) => {
    setScreenshots((prev) => prev.map((s, i) => (i === index ? dataUrl : s)));
  }, []);

  // Changing the images by hand also settles what was said about the last capture.
  const removeScreenshotAt = useCallback((index: number) => {
    setScreenshots((prev) => prev.filter((_, i) => i !== index));
    setCaptureIssue(null);
  }, []);

  const addScreenshot = useCallback((dataUrl: string) => {
    setScreenshots((prev) => [...prev, dataUrl]);
    setCaptureIssue(null);
  }, []);

  // Marks drawn on the screenshots, so they stay undoable (see ScreenshotAnnotator).
  const edits = useRef(new Map<string, ScreenshotEdit>()).current;

  const closeWidget = useCallback(() => {
    capture.current?.abort();
    setPhase('idle');
    setSelectedZone(null);
    setDraftTitle('');
    setDraftDescription('');
    setEditedFields({});
    setDraftType(null);
    setScreenshots([]);
    setCaptureIssue(null);
    edits.clear();
  }, [edits]);

  // Stops waiting for a capture: on to the form, where it can be tried again,
  // replaced by an upload or left out.
  const cancelCapture = useCallback(() => {
    if (phaseRef.current !== 'capturing') return;
    capture.current?.abort();
    setPhase('form');
  }, []);

  const draftDirty =
    !!draftTitle.trim() ||
    !!draftDescription.trim() ||
    screenshots.length > 0 ||
    resolvedFields.some((f) => !f.hidden && (fieldValues[f.name] ?? '') !== (f.defaultValue ?? ''));

  const cancelSelection = useCallback(() => {
    if (draftDirty) setPhase('form');
    else closeWidget();
  }, [draftDirty, closeWidget]);

  const cancelCountdown = useCallback(() => {
    if (timerOrigin.current === 'idle') closeWidget();
    else setPhase(timerOrigin.current);
  }, [closeWidget]);

  // Expert shortcuts: work without a click, so a menu opened on the page stays
  // open. Alt+Shift+S captures the viewport now, Alt+Shift+T starts the timer.
  useEffect(() => {
    if (!screenshot || captureUi !== 'expert') return;
    if (phase !== 'idle' && phase !== 'selecting') return;
    const onKey = (e: KeyboardEvent) => {
      if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyS') {
        if (phase === 'idle') beginSession();
        void confirmSelection(null);
      } else if (e.code === 'KeyT') {
        void startTimer();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [screenshot, captureUi, phase, beginSession, confirmSelection, startTimer]);

  const dark = isDarkTheme(theme);
  const resolvedColors = useMemo(
    () => resolveColors(dark, colors, darkColors),
    [dark, colors, darkColors],
  );

  const resolvedTypes = useMemo(
    () =>
      types.map((t): Required<FeedbackTypeOption> => {
        const o = typeof t === 'string' ? { id: t } : t;
        const builtIn = (['bug', 'feature', 'general'] as const).find((b) => b === o.id);
        const label = o.label ?? (builtIn ? resolvedMessages.typesLong[builtIn] : o.id);
        return {
          id: o.id,
          label,
          shortLabel: o.shortLabel ?? (builtIn ? resolvedMessages.types[builtIn] : label),
          icon: o.icon ?? '',
        };
      }),
    [types, resolvedMessages],
  );

  const config = useMemo<ResolvedConfig>(
    () => ({
      webhookUrl,
      projectId,
      user,
      custom,
      types: resolvedTypes,
      retry,
      selectionMode,
      captureUi,
      screenshot,
      fields: resolvedFields,
      position,
      theme,
      dark,
      colors: resolvedColors,
      messages: resolvedMessages,
      showType,
      showUrl,
      onSuccess,
      onError,
      secret,
      beforeSend,
      offlineQueue,
    }),
    [
      webhookUrl,
      projectId,
      user,
      custom,
      resolvedTypes,
      retry,
      selectionMode,
      captureUi,
      screenshot,
      resolvedFields,
      position,
      theme,
      dark,
      resolvedColors,
      resolvedMessages,
      showType,
      showUrl,
      onSuccess,
      onError,
      secret,
      beforeSend,
      offlineQueue,
    ],
  );

  const value: FeedbackContextValue = useMemo(
    () => ({
      config,
      zones,
      registerZone,
      unregisterZone,
      phase,
      openWidget,
      confirmSelection,
      captureFullPage: () => void captureWholePage(),
      addAnotherScreenshot,
      skipSelection,
      closeWidget,
      cancelSelection,
      cancelCapture,
      captureIssue,
      draftDirty,
      selectedZone,
      setSelectedZone,
      pageUrl,
      pixelPerfect,
      setPixelPerfect,
      startTimer: () => void startTimer(),
      cancelCountdown,
      countdown: phase === 'countdown' ? countdown : 0,
      timerSeconds,
      setTimerSeconds,
      draftType,
      setDraftType,
      draftTitle,
      setDraftTitle,
      draftDescription,
      setDraftDescription,
      fieldValues,
      setFieldValue,
      screenshots,
      updateScreenshotAt,
      removeScreenshotAt,
      addScreenshot,
      diagnostics: diagnosticsSnapshot,
    }),
    [
      config,
      zones,
      registerZone,
      unregisterZone,
      phase,
      openWidget,
      confirmSelection,
      captureWholePage,
      addAnotherScreenshot,
      skipSelection,
      closeWidget,
      cancelSelection,
      cancelCapture,
      captureIssue,
      draftDirty,
      selectedZone,
      pageUrl,
      pixelPerfect,
      startTimer,
      cancelCountdown,
      countdown,
      timerSeconds,
      draftType,
      draftTitle,
      draftDescription,
      fieldValues,
      setFieldValue,
      screenshots,
      updateScreenshotAt,
      removeScreenshotAt,
      addScreenshot,
      diagnosticsSnapshot,
    ],
  );

  const widget = <FeedbackWidget {...(trigger !== undefined && { trigger })} />;

  return (
    <FeedbackCtx.Provider value={value}>
      {children}
      <EditsCtx.Provider value={edits}>
        {shadowDom ? <ShadowHost dark={dark}>{widget}</ShadowHost> : widget}
      </EditsCtx.Provider>
    </FeedbackCtx.Provider>
  );
}
