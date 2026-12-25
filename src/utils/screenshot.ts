/**
 * Screenshot utility
 *
 * Goal: a faithful, pixel-perfect screenshot — for the full page AND for a
 * single selected region of the screen.
 *
 * Strategy (both scopes):
 *   - Default: modern-screenshot (domToPng) re-renders the DOM. No permission
 *     prompt, works in every browser; may drop canvas/WebGL, cross-origin
 *     iframes or some fonts.
 *   - `pixelPerfect`: Screen Capture API (getDisplayMedia + preferCurrentTab)
 *     grabs a real frame of the tab, cropped to the selection. The browser asks
 *     once; the stream is kept for further shots until releaseScreenCapture().
 *     Falls back to the DOM render when unavailable or denied.
 *
 * The widget's own UI is left out of the image: skipped while cloning for the
 * DOM render (so it stays on screen meanwhile), hidden for the one frame the
 * Screen Capture API grabs.
 */

import { domToPng } from 'modern-screenshot';
import type { ClipRect } from '../types.js';

export interface ScreenshotOptions {
  /** Capture a specific element instead of the full viewport. */
  targetEl?: HTMLElement;
  /**
   * Capture an arbitrary rectangle (CSS px, viewport-relative). Takes priority
   * over targetEl. Used by free region ("rubber-band") selection.
   */
  clip?: { x: number; y: number; width: number; height: number };
  /** Include the mouse cursor. Default: false */
  cursor?: boolean;
  /** Use the Screen Capture API (permission prompt) instead of the DOM render. */
  pixelPerfect?: boolean;
  /**
   * Extra CSS selectors whose elements are blacked out in the image, on top of
   * `[data-feedback-mask]` and password inputs.
   */
  mask?: string[];
  /**
   * Abort to give up a capture nobody waits for any more: it rejects before
   * its next DOM render (a render that is under way cannot be interrupted).
   */
  signal?: AbortSignal;
}

/** A rectangle in device pixels of a captured frame. */
export interface CropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

const WIDGET_SELECTOR = '[data-feedback-widget], [data-feedback-modal]';

/** Clone filter of the DOM render: everything but the widget's own UI. */
const notWidget = (node: Node) => !(node instanceof Element && node.matches(WIDGET_SELECTOR));

/**
 * How long the DOM render waits for one image or font of the page, in ms
 * (modern-screenshot's default is 30 s). After that the resource is left out.
 */
const RESOURCE_TIMEOUT = 5000;

// ── Hide / restore helpers ────────────────────────────────────────────────────

type HiddenEntry = { el: HTMLElement; display: string };

function hideWidgets(): HiddenEntry[] {
  return Array.from(document.querySelectorAll<HTMLElement>(WIDGET_SELECTOR)).map((el) => {
    const display = el.style.display;
    el.style.display = 'none';
    return { el, display };
  });
}

function restoreWidgets(entries: HiddenEntry[]): void {
  entries.forEach(({ el, display }) => {
    el.style.display = display;
  });
}

function hideCursor(): () => void {
  const prev = document.documentElement.style.cursor;
  document.documentElement.style.cursor = 'none';
  return () => {
    document.documentElement.style.cursor = prev;
  };
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new DOMException('Capture cancelled', 'AbortError');
}

function waitForRepaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

// ── Element resolution ────────────────────────────────────────────────────────

/**
 * Resolves the DOM element for a given zone, trying three strategies:
 * 1. Zone registry (FeedbackZone components)
 * 2. data-feedback-zone DOM attribute (auto-discovered zones)
 * 3. CSS selector path (pixel-selected elements)
 */
export function resolveTargetElement(
  zoneId: string,
  cssPath: string | undefined,
  zones: Map<string, { element: HTMLElement }>,
): HTMLElement | undefined {
  const registered = zones.get(zoneId)?.element;
  if (registered?.isConnected) return registered;

  const byAttr = document.querySelector<HTMLElement>(
    `[data-feedback-zone="${CSS.escape(zoneId)}"]`,
  );
  if (byAttr) return byAttr;

  if (cssPath) {
    const byPath = document.querySelector<HTMLElement>(cssPath);
    if (byPath) return byPath;
  }

  return undefined;
}

// ── Crop math (pure, unit-tested) ─────────────────────────────────────────────

/**
 * Maps a CSS-pixel rectangle in the viewport to a device-pixel crop rectangle
 * inside a captured frame.
 *
 * The captured frame (`frameW`×`frameH`, device px) corresponds to the visible
 * viewport (`viewportW`×`viewportH`, CSS px). `clip` is in CSS px relative to
 * the viewport (i.e. what `getBoundingClientRect()` returns). The result is
 * clamped to the frame bounds and never smaller than 1×1.
 */
export function computeCropRect(
  frameW: number,
  frameH: number,
  viewportW: number,
  viewportH: number,
  clip: { x: number; y: number; width: number; height: number },
): CropRect {
  const scaleX = viewportW > 0 ? frameW / viewportW : 1;
  const scaleY = viewportH > 0 ? frameH / viewportH : 1;

  // Clamp the clip to the visible viewport before scaling.
  const left = Math.max(0, Math.min(clip.x, viewportW));
  const top = Math.max(0, Math.min(clip.y, viewportH));
  const right = Math.max(left, Math.min(clip.x + clip.width, viewportW));
  const bottom = Math.max(top, Math.min(clip.y + clip.height, viewportH));

  const sx = Math.round(left * scaleX);
  const sy = Math.round(top * scaleY);
  const sw = Math.max(1, Math.min(frameW - sx, Math.round((right - left) * scaleX)));
  const sh = Math.max(1, Math.min(frameH - sy, Math.round((bottom - top) * scaleY)));

  return { sx, sy, sw, sh };
}

// ── Masking (sensitive elements are blacked out in every capture) ─────────────

/** Always masked: opt-in attribute and password inputs. */
export const DEFAULT_MASK_SELECTOR = '[data-feedback-mask], input[type="password"]';

/**
 * Viewport rects (CSS px) of the elements matching the mask selectors. Each
 * covers the element's box and its content, so text or children overflowing
 * the box are masked too. Parts hidden under an opaque element painted on top
 * (e.g. an open menu) are left out, so the mask does not black that out.
 */
export function collectMaskRects(
  extra: string[] = [],
  /** Moves or clips a rect for an image that is not the viewport; null drops it. */
  place: (el: Element, rect: ClipRect) => ClipRect | null = (_el, rect) => rect,
): ClipRect[] {
  const selector = [DEFAULT_MASK_SELECTOR, ...extra].join(', ');
  const out: ClipRect[] = [];
  document.querySelectorAll(selector).forEach((el) => {
    if (el.closest(WIDGET_SELECTOR)) return;
    const box = el.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(el);
    const content = range.getBoundingClientRect?.();
    let { left, top, right, bottom } = box;
    if (content && (content.width > 0 || content.height > 0)) {
      left = Math.min(left, content.left);
      top = Math.min(top, content.top);
      right = Math.max(right, content.right);
      bottom = Math.max(bottom, content.bottom);
    }
    if (right > left && bottom > top) {
      const rect = { x: left, y: top, width: right - left, height: bottom - top };
      for (const part of subtractRects(rect, opaqueCoversAbove(el, rect))) {
        const placed = place(el, part);
        if (placed) out.push(placed);
      }
    }
  });
  return out;
}

/** `rect` minus every rect in `covers`, as non-overlapping rects. */
export function subtractRects(rect: ClipRect, covers: ClipRect[]): ClipRect[] {
  let parts = [rect];
  for (const c of covers) {
    const next: ClipRect[] = [];
    for (const p of parts) {
      const x1 = Math.max(p.x, c.x);
      const y1 = Math.max(p.y, c.y);
      const x2 = Math.min(p.x + p.width, c.x + c.width);
      const y2 = Math.min(p.y + p.height, c.y + c.height);
      if (x2 <= x1 || y2 <= y1) {
        next.push(p);
        continue;
      }
      // Above and below the overlap over the full width, left and right beside it.
      if (y1 > p.y) next.push({ x: p.x, y: p.y, width: p.width, height: y1 - p.y });
      const pb = p.y + p.height;
      if (y2 < pb) next.push({ x: p.x, y: y2, width: p.width, height: pb - y2 });
      if (x1 > p.x) next.push({ x: p.x, y: y1, width: x1 - p.x, height: y2 - y1 });
      const pr = p.x + p.width;
      if (x2 < pr) next.push({ x: x2, y: y1, width: pr - x2, height: y2 - y1 });
    }
    parts = next;
  }
  return parts;
}

/**
 * Rects (CSS px) of opaque elements painted above `el` within `rect`, found by
 * hit-testing a grid of points. Every doubt (no hit-testing, `el` not hit,
 * translucency, rotation, clipping) leaves the area masked: a black menu
 * corner is acceptable, a leaked password is not.
 */
function opaqueCoversAbove(el: Element, rect: ClipRect): ClipRect[] {
  if (typeof document.elementsFromPoint !== 'function') return [];
  const covers = new Map<Element, ClipRect | null>();
  // ≤ 40 samples per axis; small occluders between samples just stay masked.
  const step = Math.max(8, Math.max(rect.width, rect.height) / 40);
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  for (let y = rect.y + step / 2; y < rect.y + rect.height; y += step) {
    for (let x = rect.x + step / 2; x < rect.x + rect.width; x += step) {
      if (x < 0 || y < 0 || x >= vw || y >= vh) continue;
      const above: Element[] = [];
      let hitEl = false;
      for (const hit of document.elementsFromPoint(x, y)) {
        if (hit === el || el.contains(hit)) {
          hitEl = true;
          break;
        }
        // Ancestors paint below el; widget elements are hidden in the capture.
        if (!hit.contains(el) && !hit.closest(WIDGET_SELECTOR)) above.push(hit);
      }
      // Only what is provably stacked above el may lift the mask.
      if (!hitEl) continue;
      for (const a of above) if (!covers.has(a)) covers.set(a, opaqueRect(a));
    }
  }
  return [...covers.values()].filter((r): r is ClipRect => r !== null);
}

/** The area `el` paints fully opaque (CSS px, viewport), or null when unsure. */
function opaqueRect(el: Element): ClipRect | null {
  const cs = getComputedStyle(el);
  // An empty value means the browser lacks the property, i.e. its default applies.
  if (cs.visibility !== 'visible' || (cs.mixBlendMode || 'normal') !== 'normal') return null;
  if ((cs.backgroundClip || 'border-box') !== 'border-box' || alpha(cs.backgroundColor) < 1) {
    return null;
  }
  const b = el.getBoundingClientRect();
  let x1 = b.left;
  let y1 = b.top;
  let x2 = b.right;
  let y2 = b.bottom;
  for (let a: Element | null = el; a; a = a.parentElement) {
    const s = getComputedStyle(a);
    if (parseFloat(s.opacity) < 1 || (s.filter || 'none') !== 'none') return null;
    if ((s.clipPath || 'none') !== 'none') return null;
    if ((s.maskImage || 'none') !== 'none' || !isAxisAligned(s.transform)) return null;
    // Clipping ancestors cut the painted area down to their padding box.
    const clips = (o: string) => (o || 'visible') !== 'visible';
    if (a !== el && (clips(s.overflowX) || clips(s.overflowY))) {
      const r = a.getBoundingClientRect();
      x1 = Math.max(x1, r.left + a.clientLeft);
      y1 = Math.max(y1, r.top + a.clientTop);
      x2 = Math.min(x2, r.left + a.clientLeft + a.clientWidth);
      y2 = Math.min(y2, r.top + a.clientTop + a.clientHeight);
    }
  }
  // Rounded corners are not painted: shrink by the largest radius.
  const size = Math.max(b.width, b.height);
  const radius = Math.max(
    0,
    ...[
      cs.borderTopLeftRadius,
      cs.borderTopRightRadius,
      cs.borderBottomRightRadius,
      cs.borderBottomLeftRadius,
    ].flatMap((v) =>
      (v || '')
        .split(' ')
        .map((p) => (p.endsWith('%') ? (parseFloat(p) * size) / 100 : parseFloat(p) || 0)),
    ),
  );
  x1 += radius;
  y1 += radius;
  x2 -= radius;
  y2 -= radius;
  return x2 > x1 && y2 > y1 ? { x: x1, y: y1, width: x2 - x1, height: y2 - y1 } : null;
}

/** Alpha of a computed `rgb()`/`rgba()` colour; 0 for anything else. */
function alpha(color: string): number {
  const m = /^rgba?\(([^)]+)\)$/.exec(color.trim());
  if (!m?.[1]) return 0;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean);
  if (parts.length === 3) return 1;
  const a = parts[3] ?? '0';
  return a.endsWith('%') ? parseFloat(a) / 100 : parseFloat(a);
}

/** No rotation or skew: the bounding rect is the painted area. */
function isAxisAligned(transform: string): boolean {
  if (!transform || transform === 'none') return true;
  const m = /^matrix\(([^)]+)\)$/.exec(transform);
  if (!m?.[1]) return false;
  const [, b, c] = m[1].split(',').map(parseFloat);
  return b === 0 && c === 0;
}

/**
 * Maps viewport mask rects (CSS px) into the pixel space of a crop taken from
 * a frame scaled by `scaleX`/`scaleY`. Rects outside the crop are dropped.
 */
export function maskRectsInCrop(
  rects: ClipRect[],
  crop: CropRect,
  scaleX: number,
  scaleY: number,
): ClipRect[] {
  const out: ClipRect[] = [];
  for (const r of rects) {
    // Rounded outwards: a masked pixel row too many beats one too few.
    const x1 = Math.max(0, Math.floor(r.x * scaleX) - crop.sx);
    const y1 = Math.max(0, Math.floor(r.y * scaleY) - crop.sy);
    const x2 = Math.min(crop.sw, Math.ceil((r.x + r.width) * scaleX) - crop.sx);
    const y2 = Math.min(crop.sh, Math.ceil((r.y + r.height) * scaleY) - crop.sy);
    if (x2 > x1 && y2 > y1) out.push({ x: x1, y: y1, width: x2 - x1, height: y2 - y1 });
  }
  return out;
}

/**
 * Draws `crop` of `source` (a frame of the viewport) onto a new canvas and
 * blacks out the mask rects. Returns a PNG data URL.
 */
function renderCrop(
  source: CanvasImageSource,
  frameW: number,
  frameH: number,
  clip: ClipRect | undefined,
  masks: ClipRect[],
): string {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const crop: CropRect = clip
    ? computeCropRect(frameW, frameH, vw, vh, clip)
    : { sx: 0, sy: 0, sw: frameW, sh: frameH };
  const canvas = document.createElement('canvas');
  canvas.width = crop.sw;
  canvas.height = crop.sh;
  const ctx = canvas.getContext('2d');
  // No canvas → no way to mask: fail rather than leak masked content.
  if (!ctx) throw new Error('No 2d context');
  ctx.drawImage(source, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.sw, crop.sh);
  ctx.fillStyle = '#000';
  const scaleX = vw > 0 ? frameW / vw : 1;
  const scaleY = vh > 0 ? frameH / vh : 1;
  for (const m of maskRectsInCrop(masks, crop, scaleX, scaleY)) {
    ctx.fillRect(m.x, m.y, m.width, m.height);
  }
  return canvas.toDataURL('image/png');
}

// ── Scroll offsets (modern-screenshot clones the DOM and loses them) ──────────

const SCROLL_ATTR = 'data-fw-scroll';

/**
 * Tags every scrolled element (and body, for the document scroll) with its
 * offsets so the clone created by modern-screenshot can reproduce them.
 * Returns a cleanup function that removes the tags again.
 */
export function markScrollOffsets(): () => void {
  const marked: Element[] = [];
  const mark = (el: Element, x: number, y: number) => {
    if (!x && !y) return;
    el.setAttribute(SCROLL_ATTR, `${x},${y}`);
    marked.push(el);
  };
  document.querySelectorAll('*').forEach((el) => {
    if (el !== document.documentElement && el !== document.body) {
      mark(el, el.scrollLeft, el.scrollTop);
    }
  });
  // Document scroll: the root clone is <body>, so shift its content.
  mark(
    document.body,
    window.scrollX || document.body.scrollLeft,
    window.scrollY || document.body.scrollTop,
  );
  return () => marked.forEach((el) => el.removeAttribute(SCROLL_ATTR));
}

/**
 * Shifts the content of a cloned, tagged scroll container by its scroll offset.
 * In-flow children get `position: relative` + left/top (works for text and
 * inline children too), positioned children a translate. `fixed` and `sticky`
 * children are left alone: they do not move with the scroll content.
 */
export function applyScrollOffset(clone: Node): void {
  if (!(clone instanceof HTMLElement)) return;
  const attr = clone.getAttribute(SCROLL_ATTR);
  if (!attr) return;
  clone.removeAttribute(SCROLL_ATTR);
  const [x = 0, y = 0] = attr.split(',').map(Number);
  clone.style.overflow = 'hidden';
  Array.from(clone.childNodes).forEach((child) => {
    let el: HTMLElement;
    if (child.nodeType === Node.TEXT_NODE) {
      if (!child.textContent?.trim()) return;
      el = document.createElement('span');
      clone.replaceChild(el, child);
      el.appendChild(child);
    } else if (child instanceof HTMLElement) {
      el = child;
    } else return;
    const pos = el.style.position;
    if (pos === 'fixed' || pos === 'sticky') {
      // The shifted siblings become positioned and would paint over it.
      if (!el.style.zIndex || el.style.zIndex === 'auto') el.style.zIndex = '1';
      return;
    }
    if (!pos || pos === 'static') {
      // important: the clone carries computed inset-block/inset-inline
      // longhands after top/left, which would otherwise reset the offset.
      el.style.position = 'relative';
      el.style.setProperty('left', `${-x}px`, 'important');
      el.style.setProperty('top', `${-y}px`, 'important');
    } else {
      const t = el.style.transform;
      el.style.transform = `translate(${-x}px, ${-y}px)${t && t !== 'none' ? ` ${t}` : ''}`;
    }
  });
}

// ── Offscreen pruning (modern-screenshot copies every computed style of every
//    cloned node, which takes seconds on large pages) ─────────────────────────

const SIZE_ATTR = 'data-fw-size';
/** Extra margin around the viewport so shadows/outlines near the edge survive. */
const PRUNE_MARGIN = 100;

/**
 * Finds the elements that (or whose descendants) intersect the viewport.
 * Children of all other elements are skipped while cloning; those elements
 * stay in the clone as empty boxes of their original size, so the layout of
 * the visible part does not shift. Returns the clone filter and a cleanup.
 */
export function markOffscreen(
  /** Bottom edge of the captured area (CSS px from the viewport's top). */
  bottom = window.innerHeight,
): { keep: (node: Node) => boolean; cleanup: () => void } {
  const visible = new Set<Element>();
  const all = document.body.querySelectorAll('*');
  all.forEach((el) => {
    const r = el.getBoundingClientRect();
    if (
      (!r.width && !r.height) ||
      r.bottom < -PRUNE_MARGIN ||
      r.right < -PRUNE_MARGIN ||
      r.top > bottom + PRUNE_MARGIN ||
      r.left > window.innerWidth + PRUNE_MARGIN
    ) {
      return;
    }
    // Fixed/absolute descendants can be visible inside an offscreen parent,
    // so visibility propagates upwards rather than being judged per parent.
    for (let e: Element | null = el; e && !visible.has(e); e = e.parentElement) visible.add(e);
  });

  // Pin the size of the empty boxes (parent visible, element not). Document
  // order visits parents first, so fully kept subtrees cascade to children.
  const sized: Element[] = [];
  const full = new Set<Element>();
  all.forEach((el) => {
    const parent = el.parentElement;
    if (parent && full.has(parent)) {
      visible.add(el);
      full.add(el);
      return;
    }
    if (visible.has(el) || !parent || !visible.has(parent)) return;
    if (!el.firstChild) return;
    const cs = getComputedStyle(el);
    // Inline-level boxes sit on their content's baseline (and inline ones have
    // no size of their own): emptying them would shift the line, so keep them.
    if (cs.display.startsWith('inline') || cs.display === 'contents') {
      visible.add(el);
      full.add(el);
      return;
    }
    el.setAttribute(SIZE_ATTR, `${cs.width};${cs.height}`);
    sized.push(el);
  });

  return {
    keep: (node) => {
      const parent = node.parentElement;
      return !parent || parent === document.body || visible.has(parent);
    },
    cleanup: () => sized.forEach((el) => el.removeAttribute(SIZE_ATTR)),
  };
}

/** Restores the size of a pruned (emptied) clone. */
function applyPrunedSize(clone: Node): void {
  if (!(clone instanceof HTMLElement)) return;
  const attr = clone.getAttribute(SIZE_ATTR);
  if (!attr) return;
  clone.removeAttribute(SIZE_ATTR);
  const [width = '', height = ''] = attr.split(';');
  clone.style.width = width;
  clone.style.height = height;
}

// ── Method 1: modern-screenshot (default) ─────────────────────────────────────

async function captureViaModernScreenshot(signal?: AbortSignal): Promise<string> {
  throwIfAborted(signal);
  const unmark = markScrollOffsets();
  const pruned = markOffscreen();

  try {
    return await domToPng(document.body, {
      scale: window.devicePixelRatio ?? 1,
      backgroundColor: pageBackground(),
      filter: (node) => notWidget(node) && pruned.keep(node),
      onCloneEachNode: (clone) => {
        applyPrunedSize(clone);
        applyScrollOffset(clone);
      },
      width: window.innerWidth,
      height: window.innerHeight,
      style: bodyBox(),
      timeout: RESOURCE_TIMEOUT,
    });
  } finally {
    pruned.cleanup();
    unmark();
  }
}

/**
 * modern-screenshot drops the root's margins, so the browser's 8px default
 * would shift the page under the masks and the crop. Render body where it is.
 */
export function bodyBox(): { margin: string; width: string } {
  const { marginTop, marginRight, marginBottom, marginLeft } = getComputedStyle(document.body);
  return {
    margin: `${marginTop} ${marginRight} ${marginBottom} ${marginLeft}`,
    width: `${document.body.getBoundingClientRect().width}px`,
  };
}

/**
 * The colour the browser fills the viewport with: html's background, else
 * body's (CSS background propagation), else white. Rendering only body would
 * leave its margins blank.
 */
function pageBackground(): string {
  for (const el of [document.documentElement, document.body]) {
    const color = getComputedStyle(el).backgroundColor;
    if (alpha(color) > 0) return color;
  }
  return '#ffffff';
}

// ── Method 2: Screen Capture API (full page + cropped region) ─────────────────

export function isScreenCaptureSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
    typeof ImageCapture !== 'undefined'
  );
}

/**
 * Grabs a frame of the current tab via the Screen Capture API. When `clip` is
 * provided (CSS px, viewport-relative) the frame is cropped to that region,
 * yielding a pixel-perfect screenshot of just the selected element.
 */
// Kept open between shots so "add another image" doesn't prompt again.
let liveStream: MediaStream | null = null;

/** Stops the kept screen-capture stream (ends the browser's sharing indicator). */
export function releaseScreenCapture(): void {
  liveStream?.getTracks().forEach((t) => t.stop());
  liveStream = null;
}

/**
 * Asks for the screen share now (needs a user gesture), so a later capture
 * without one, e.g. at the end of a countdown, can reuse the stream.
 */
export async function prepareScreenCapture(cursor = false): Promise<void> {
  await getCaptureTrack(cursor);
}

async function getCaptureTrack(cursor: boolean): Promise<MediaStreamTrack> {
  const kept = liveStream?.getVideoTracks()[0];
  // The user may have ended sharing via the browser bar in between.
  if (kept?.readyState === 'live') return kept;
  releaseScreenCapture();
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: {
      displaySurface: 'browser',
      ...(cursor ? {} : { cursor: 'never' }),
    },
    preferCurrentTab: true,
    audio: false,
  } as DisplayMediaStreamOptions & MediaStreamConstraints);
  const track = stream.getVideoTracks()[0];
  if (!track) {
    stream.getTracks().forEach((t) => t.stop());
    throw new Error('No video track');
  }
  liveStream = stream;
  return track;
}

async function captureViaScreenCaptureAPI(
  cursor: boolean,
  clip: ClipRect | undefined,
  masks: ClipRect[],
): Promise<string> {
  const track = await getCaptureTrack(cursor);

  try {
    const imageCapture = new ImageCapture(track);

    const hidden = hideWidgets();
    const restoreCur = cursor ? null : hideCursor();
    let bitmap: ImageBitmap;
    try {
      await waitForRepaint();
      bitmap = await imageCapture.grabFrame();
    } finally {
      restoreCur?.();
      restoreWidgets(hidden);
    }

    return renderCrop(bitmap, bitmap.width, bitmap.height, clip, masks);
  } catch (err) {
    releaseScreenCapture();
    throw err;
  }
}

// ── Public API ────────────────────────────────────────────────────────────────

function isUserAbort(err: unknown): boolean {
  return err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'AbortError');
}

/** Scrolls an element into view if it lies (partly) outside the viewport. */
async function ensureInViewport(el: HTMLElement): Promise<void> {
  const r = el.getBoundingClientRect();
  const offscreen =
    r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth;
  if (offscreen) {
    el.scrollIntoView({ block: 'center', inline: 'center' });
    await waitForRepaint();
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

/** Longest edge of added images; matches a full-page capture on a retina screen. */
export const MAX_IMAGE_EDGE = 2560;

/** Scales `width`×`height` down (never up) so the longest edge fits `maxEdge`. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number,
): { width: number; height: number } {
  const scale = Math.min(1, maxEdge / Math.max(width, height, 1));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

/**
 * Converts an image file (any browser-decodable format) to a PNG data URL,
 * downscaled to `maxEdge` so huge photos don't bloat the webhook payload.
 */
export async function blobToPngDataUrl(blob: Blob, maxEdge = MAX_IMAGE_EDGE): Promise<string> {
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const { width, height } = fitWithin(img.naturalWidth, img.naturalHeight, maxEdge);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('No 2d context');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
    return canvas.toDataURL('image/png');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Crops a full-viewport PNG data URL and blacks out the masks. */
async function cropDataUrl(
  dataUrl: string,
  clip: ClipRect | undefined,
  masks: ClipRect[],
): Promise<string> {
  if (!clip && masks.length === 0) return dataUrl;
  const img = await loadImage(dataUrl);
  return renderCrop(img, img.width, img.height, clip, masks);
}

export async function captureScreenshot(options: ScreenshotOptions = {}): Promise<string> {
  const { targetEl, cursor = false, pixelPerfect = false, mask = [], signal } = options;
  // Let the UI state that triggered the capture (e.g. the "capturing…" bar)
  // render first: it stays on screen during a DOM render. Well within user activation.
  await waitForRepaint();

  // Resolve the crop region (viewport-relative CSS px): explicit clip wins,
  // otherwise derive it from the target element (scrolling it into view first).
  let clip = options.clip;
  if (!clip && targetEl) {
    await ensureInViewport(targetEl);
    const rect = targetEl.getBoundingClientRect();
    clip = { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
  }

  // Measured after any scrolling above; the capture itself does not scroll.
  const masks = collectMaskRects(mask);

  // Opt-in: pixel-perfect capture of the tab, cropped to the selection.
  if (pixelPerfect && isScreenCaptureSupported()) {
    try {
      return await captureViaScreenCaptureAPI(cursor, clip, masks);
    } catch (err) {
      if (!isUserAbort(err)) {
        console.warn(
          '[feedback-widget] Screen Capture API failed, falling back to DOM render:',
          err,
        );
      }
      // fall through to modern-screenshot
    }
  }

  // Default: re-render the DOM (no permission needed).
  const full = await captureViaModernScreenshot(signal);
  return cropDataUrl(full, clip, masks);
}

// ── Full page (everything the page scrolls through, not just the viewport) ────

/**
 * The element that scrolls the page: the document, or else the largest
 * scroll container (app shells scroll e.g. `main`, not the document). Null
 * when nothing page-sized scrolls.
 */
export function findPageScroller(): HTMLElement | null {
  const root = document.scrollingElement as HTMLElement | null;
  if (root && root.scrollHeight > root.clientHeight + 1) return root;
  let best: HTMLElement | null = null;
  let bestArea = 0;
  for (const el of Array.from(document.body.querySelectorAll<HTMLElement>('*'))) {
    if (el.scrollHeight <= el.clientHeight + 1 || el.closest(WIDGET_SELECTOR)) continue;
    const overflow = getComputedStyle(el).overflowY;
    if (overflow !== 'auto' && overflow !== 'scroll') continue;
    const area = el.clientWidth * el.clientHeight;
    if (area > bestArea) {
      best = el;
      bestArea = area;
    }
  }
  // A list scrolling inside a dialog or a sidebar is not "the page".
  return bestArea >= window.innerWidth * window.innerHeight * 0.25 ? best : null;
}

/** Browsers refuse canvases with a longer edge. */
export const MAX_FULL_PAGE_EDGE = 16384;
/** Most pixels of one image: the canvas limit of iOS Safari, and a size a webhook still takes. */
export const MAX_FULL_PAGE_AREA = 16_777_216;

/** Device-pixel scale for a page of `width`×`height` CSS px. */
export function fullPageScale(width: number, height: number, dpr: number): number {
  return Math.min(
    dpr,
    MAX_FULL_PAGE_EDGE / Math.max(width, height, 1),
    Math.sqrt(MAX_FULL_PAGE_AREA / Math.max(width * height, 1)),
  );
}

/** Most CSS px of height that fit one image of `width` without shrinking the page below 1:1. */
export const maxFullPageHeight = (width: number) =>
  Math.min(MAX_FULL_PAGE_EDGE, Math.floor(MAX_FULL_PAGE_AREA / Math.max(width, 1)));

/**
 * The stretch of a scroller's content that goes into one image: all of it
 * when it fits `maxSize`, otherwise `maxSize` CSS px around what is visible
 * now (the top of the page while the user has not scrolled far).
 */
export function fullPageWindow(
  scrollHeight: number,
  clientHeight: number,
  scrollTop: number,
  maxSize: number,
): { start: number; size: number } {
  const size = Math.min(scrollHeight, maxSize);
  const centred = Math.round(scrollTop + clientHeight / 2 - size / 2);
  return { start: Math.max(0, Math.min(scrollHeight - size, centred)), size };
}

function intersectRects(a: ClipRect, b: ClipRect): ClipRect | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return right > x && bottom > y ? { x, y, width: right - x, height: bottom - y } : null;
}

/**
 * Captures the whole page: the viewport with the page scroller's complete
 * content in place of its visible part, so long pages are not cut off. The
 * scroller is scrolled to the top meanwhile and restored afterwards. Always a
 * DOM render (the Screen Capture API only sees the viewport). Falls back to
 * a viewport capture when nothing scrolls.
 *
 * A page too long for one readable image (see {@link maxFullPageHeight}) is
 * not shrunk: the part around the current scroll position is captured instead
 * and `onPartial` is called.
 */
export async function captureFullPage(
  options: Pick<ScreenshotOptions, 'cursor' | 'mask' | 'signal'> & { onPartial?: () => void } = {},
): Promise<string> {
  const { cursor = false, mask = [], signal } = options;
  await waitForRepaint();
  throwIfAborted(signal);
  const scroller = findPageScroller();
  if (!scroller) return captureScreenshot({ cursor, mask, ...(signal && { signal }) });

  const isDoc = scroller === document.scrollingElement;
  const { scrollTop, scrollLeft } = scroller;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // What the image shows besides the scroller's content (app shell around it).
  const around = isDoc ? 0 : vh - scroller.clientHeight;
  const { start, size } = fullPageWindow(
    scroller.scrollHeight,
    scroller.clientHeight,
    scrollTop,
    maxFullPageHeight(vw) - around,
  );
  const partial = size < scroller.scrollHeight;
  if (partial) options.onPartial?.();
  scroller.scrollTo(0, start);
  await waitForRepaint();
  try {
    const rect = isDoc ? new DOMRect(0, 0, vw, vh) : scroller.getBoundingClientRect();
    const extra = size - scroller.clientHeight;
    const scale = fullPageScale(vw, vh + extra, window.devicePixelRatio ?? 1);
    const background = pageBackground();
    // The scroller's content sits at its viewport position plus its offset,
    // so these rects (beyond the viewport too) fit the image.
    const content = { x: rect.left, y: rect.top, width: rect.width, height: size };
    const masks = collectMaskRects(
      mask,
      isDoc
        ? undefined
        : (el, r) => {
            // Inside the scroller: only what is in the captured stretch.
            if (scroller.contains(el)) return intersectRects(r, content);
            // Below it: moved down along with that part of the page.
            return r.y >= rect.bottom ? { ...r, y: r.y + extra } : r;
          },
    );

    const base = isDoc ? null : await loadImage(await captureViaModernScreenshot(signal));

    throwIfAborted(signal);
    const unmark = markScrollOffsets();
    // Only worth it when most of the page is left out anyway.
    const pruned = partial ? markOffscreen(vh + extra) : null;
    let long: HTMLImageElement;
    try {
      long = await loadImage(
        await domToPng(isDoc ? document.body : scroller, {
          scale,
          backgroundColor: background,
          width: rect.width,
          height: size,
          style: { overflow: 'visible', maxHeight: 'none', ...(isDoc && bodyBox()) },
          filter: (node) => notWidget(node) && (!pruned || pruned.keep(node)),
          onCloneEachNode: (clone) => {
            applyPrunedSize(clone);
            applyScrollOffset(clone);
          },
          timeout: RESOURCE_TIMEOUT,
        }),
      );
    } finally {
      pruned?.cleanup();
      unmark();
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round((isDoc ? size : vh + extra) * scale);
    const ctx = canvas.getContext('2d');
    // No canvas → no way to mask: fail rather than leak masked content.
    if (!ctx) throw new Error('No 2d context');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    if (base) {
      const bottom = Math.min(rect.bottom, vh);
      const sy = (bottom / vh) * base.height;
      // Viewport above the scroller's bottom edge, then what lies below it, moved down.
      ctx.drawImage(base, 0, 0, base.width, sy, 0, 0, canvas.width, bottom * scale);
      if (bottom < vh) {
        ctx.drawImage(
          base,
          0,
          sy,
          base.width,
          base.height - sy,
          0,
          (bottom + extra) * scale,
          canvas.width,
          (vh - bottom) * scale,
        );
      }
    }
    ctx.drawImage(long, rect.left * scale, rect.top * scale, long.width, long.height);
    ctx.fillStyle = '#000';
    for (const m of masks) {
      // Rounded outwards: a masked pixel row too many beats one too few.
      const x = Math.floor(m.x * scale);
      const y = Math.floor(m.y * scale);
      ctx.fillRect(
        x,
        y,
        Math.ceil((m.x + m.width) * scale) - x,
        Math.ceil((m.y + m.height) * scale) - y,
      );
    }
    return canvas.toDataURL('image/png');
  } finally {
    scroller.scrollTo(scrollLeft, scrollTop);
  }
}
