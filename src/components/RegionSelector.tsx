import React, { useEffect, useCallback, useRef, useState } from 'react';
import { useFeedbackContext } from '../context/FeedbackContext.js';
import { getCssPath } from '../utils/css-selector.js';
import { format } from '../i18n.js';
import type { ZoneRegistration } from '../types.js';

/**
 * Selection during the 'selecting' phase. Supports two gestures:
 *
 *  • Click an element  → selects that single DOM element (like a pixel pick).
 *  • Drag a rectangle  → selects a free region spanning whatever is underneath,
 *                        so the user can grab several components / an exact area.
 *
 * Active for selectionMode 'pixel' | 'hybrid' | 'region'. In 'region' mode only
 * dragging is offered; in 'hybrid' mode zones take priority over element clicks.
 * Also outlines zones and handles clicks on them ('zone' | 'hybrid'), whether
 * they come from <FeedbackZone> or from `data-feedback-zone` attributes.
 */

const DRAG_THRESHOLD = 6;

interface DragState {
  startX: number;
  startY: number;
  dragging: boolean;
  moved: boolean;
}

export function RegionSelector() {
  const { phase, config, confirmSelection, zones, selectedZone } = useFeedbackContext();

  const isActive =
    phase === 'selecting' &&
    (config.selectionMode === 'pixel' ||
      config.selectionMode === 'hybrid' ||
      config.selectionMode === 'region');

  const zonesSelectable = config.selectionMode === 'zone' || config.selectionMode === 'hybrid';

  const [rect, setRect] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const dragRef = useRef<DragState>({ startX: 0, startY: 0, dragging: false, moved: false });

  const getZoneForElement = useCallback(
    (el: Element) => {
      // Nested zones: the innermost one wins.
      let found: ZoneRegistration | null = null;
      for (const zone of zones.values()) {
        if (zone.element.contains(el) && (!found || found.element.contains(zone.element))) {
          found = zone;
        }
      }
      return found;
    },
    [zones],
  );

  // Outline the zones while selecting.
  const selectedId = selectedZone?.id;
  useEffect(() => {
    if (phase !== 'selecting' || !zonesSelectable) return;
    const restore = [...zones.values()].map(({ id, element: { style } }) => {
      const { outline, outlineOffset, cursor } = style;
      style.outline = id === selectedId ? '2px solid #22c55e' : '2px dashed #60a5fa';
      style.outlineOffset = '3px';
      style.cursor = 'crosshair';
      return () => Object.assign(style, { outline, outlineOffset, cursor });
    });
    return () => restore.forEach((r) => r());
  }, [phase, zonesSelectable, zones, selectedId]);

  useEffect(() => {
    if (!isActive) return;

    const allowPixel = config.selectionMode !== 'region';
    let highlighted: HTMLElement | null = null;

    const prevUserSelect = document.body.style.userSelect;
    document.body.style.userSelect = 'none';

    function isWidget(el: Element | null): boolean {
      return !!el && !!(el as HTMLElement).closest?.('[data-feedback-widget]');
    }

    function highlight(el: HTMLElement | null) {
      if (highlighted && highlighted !== el) {
        highlighted.style.removeProperty('outline');
        highlighted.style.removeProperty('outline-offset');
        highlighted.style.removeProperty('cursor');
      }
      if (el) {
        el.style.outline = '2px solid #f97316';
        el.style.outlineOffset = '2px';
        el.style.cursor = 'crosshair';
      }
      highlighted = el;
    }

    function stopDrag() {
      dragRef.current.dragging = false;
      setRect(null);
    }

    // Keeps the page from scrolling under a one-finger selection. Not done with
    // `touch-action`, which would also rule out scrolling with two fingers.
    function onTouchMove(e: TouchEvent) {
      if (dragRef.current.dragging && e.cancelable) e.preventDefault();
    }

    function onPointerDown(e: PointerEvent) {
      const target = e.target as HTMLElement;
      if (isWidget(target)) return;
      // A second finger scrolls or zooms the page instead of selecting.
      if (e.isPrimary === false) return stopDrag();
      e.preventDefault();
      dragRef.current = { startX: e.clientX, startY: e.clientY, dragging: true, moved: false };
    }

    function onPointerMove(e: PointerEvent) {
      const st = dragRef.current;
      if (st.dragging) {
        const dx = e.clientX - st.startX;
        const dy = e.clientY - st.startY;
        if (Math.abs(dx) > DRAG_THRESHOLD || Math.abs(dy) > DRAG_THRESHOLD) st.moved = true;
        if (st.moved) {
          highlight(null);
          setRect({
            x: Math.min(st.startX, e.clientX),
            y: Math.min(st.startY, e.clientY),
            w: Math.abs(dx),
            h: Math.abs(dy),
          });
        }
        return;
      }
      if (!allowPixel) return;
      const target = e.target as HTMLElement;
      if (isWidget(target)) {
        highlight(null);
        return;
      }
      if (config.selectionMode === 'hybrid' && getZoneForElement(target)) {
        highlight(null);
        return;
      }
      highlight(target);
    }

    function onPointerUp(e: PointerEvent) {
      const st = dragRef.current;
      if (!st.dragging) return;
      st.dragging = false;

      if (st.moved) {
        const x = Math.min(st.startX, e.clientX);
        const y = Math.min(st.startY, e.clientY);
        const w = Math.abs(e.clientX - st.startX);
        const h = Math.abs(e.clientY - st.startY);
        setRect(null);
        highlight(null);
        if (w < 4 || h < 4) return;
        confirmSelection(
          {
            id: 'region',
            label: format(config.messages.selection.region, {
              width: Math.round(w),
              height: Math.round(h),
            }),
            meta: {
              region: {
                x: Math.round(x),
                y: Math.round(y),
                width: Math.round(w),
                height: Math.round(h),
              },
            },
          },
          { x, y, width: w, height: h },
        );
        return;
      }

      // No drag → treat as an element click (pixel pick).
      if (!allowPixel) return;
      const target = e.target as HTMLElement;
      if (isWidget(target)) return;
      const zone = config.selectionMode === 'hybrid' ? getZoneForElement(target) : null;
      if (zone) return; // selected by the click handler below
      const r = target.getBoundingClientRect();
      const cssPath = getCssPath(target);
      highlight(null);
      if (r.width < 1 || r.height < 1) return;
      // Capture by the element's bounding box directly (we already have the
      // element) — avoids re-resolving via querySelector, which would throw on
      // unescaped Tailwind-style class selectors.
      confirmSelection(
        {
          id: cssPath,
          label: target.tagName.toLowerCase() + (target.id ? `#${target.id}` : ''),
          cssPath,
          meta: {
            tagName: target.tagName,
            boundingBox: {
              top: Math.round(r.top),
              left: Math.round(r.left),
              width: Math.round(r.width),
              height: Math.round(r.height),
            },
          },
        },
        { x: r.left, y: r.top, width: r.width, height: r.height },
      );
    }

    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('pointermove', onPointerMove, true);
    document.addEventListener('pointerup', onPointerUp, true);
    document.addEventListener('pointercancel', stopDrag, true);
    document.addEventListener('touchmove', onTouchMove, { capture: true, passive: false });

    return () => {
      highlight(null);
      document.body.style.userSelect = prevUserSelect;
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('pointermove', onPointerMove, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      document.removeEventListener('pointercancel', stopDrag, true);
      document.removeEventListener('touchmove', onTouchMove, true);
    };
  }, [
    isActive,
    config.selectionMode,
    config.messages.selection.region,
    getZoneForElement,
    confirmSelection,
  ]);

  // Swallow page clicks while selecting/capturing so the user's click doesn't
  // also activate the element underneath (navigate, open menus, submit forms…).
  // Always mounted + reads a live phase ref to avoid a teardown race on the
  // selecting → capturing transition.
  const phaseRef = useRef(phase);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    const mode = config.selectionMode;
    if (mode === 'none') return;
    function onClickCapture(e: MouseEvent) {
      const p = phaseRef.current;
      if (p !== 'selecting' && p !== 'capturing') return;
      const target = e.target as HTMLElement;
      if (target.closest?.('[data-feedback-widget]')) return;
      const zone = zonesSelectable ? getZoneForElement(target) : null;
      // In zone mode the page around the zones stays usable.
      if (mode === 'zone' && !zone) return;
      e.preventDefault();
      e.stopPropagation();
      // A drag that ends on a zone also fires a click; the region is taken already.
      if (zone && p === 'selecting' && !dragRef.current.moved) {
        const { id, label, meta } = zone;
        confirmSelection({ id, label, ...(meta !== undefined && { meta }) });
      }
    }
    document.addEventListener('click', onClickCapture, true);
    return () => document.removeEventListener('click', onClickCapture, true);
  }, [config.selectionMode, zonesSelectable, getZoneForElement, confirmSelection]);

  if (!rect) return null;
  return (
    <div
      data-feedback-widget
      style={{
        position: 'fixed',
        left: `${rect.x}px`,
        top: `${rect.y}px`,
        width: `${rect.w}px`,
        height: `${rect.h}px`,
        border: '2px solid #f97316',
        backgroundColor: 'rgba(249,115,22,0.12)',
        boxShadow: '0 0 0 9999px rgba(0,0,0,0.12)',
        zIndex: 9997,
        pointerEvents: 'none',
      }}
    />
  );
}
