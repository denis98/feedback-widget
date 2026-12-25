import React, { useEffect, useRef, useState, useCallback } from 'react';
import { format } from '../i18n.js';
import { tint } from '../theme.js';
import type { Messages } from '../i18n.js';

/**
 * Inline screenshot annotator (left pane of the feedback dialog).
 *
 * Shows the screenshot as large as the pane allows and lets the user mark it
 * up: freehand pen or rectangle, in a choice of colours, with undo / clear.
 * After every change the annotations are flattened onto the image and passed
 * to `onChange` as a PNG data URL. Remount (key) it to load a different image.
 * The marks and the image under them are kept in `edits`, so they can still
 * be undone after switching to another image and back.
 *
 * Dependency-free: a single <canvas> sized to the image's natural resolution
 * (so the export stays full-res) and scaled down for display.
 */

type Tool = 'pen' | 'rect' | 'redact';

interface Point {
  x: number;
  y: number;
}

export type Shape =
  | { type: 'pen'; color: string; width: number; points: Point[] }
  | { type: 'rect' | 'redact'; color: string; width: number; start: Point; end: Point };

const COLORS = ['#ef4444', '#f59e0b', '#22c55e', '#3b82f6', '#111827', '#ffffff'];
const DEFAULT_COLOR = '#ef4444';

/** The marks on an annotated image and the image under them. */
export interface ScreenshotEdit {
  base: string;
  shapes: Shape[];
}

interface ScreenshotAnnotatorProps {
  src: string;
  /** Accent for the active tool. */
  primary: string;
  messages: Messages;
  /** Finger-sized controls. */
  touch?: boolean;
  /** Undo state by annotated image; read at mount, kept current on every change. */
  edits: Map<string, ScreenshotEdit>;
  onChange: (dataUrl: string) => void;
}

export function ScreenshotAnnotator({
  src,
  primary,
  messages,
  touch = false,
  edits,
  onChange,
}: ScreenshotAnnotatorProps) {
  const m = messages.annotator;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const areaRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const drawingRef = useRef<Shape | null>(null);

  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState<string>(DEFAULT_COLOR);
  // `src` was annotated before (and this component remounted since): pick up
  // its marks and the image under them, so undo still works.
  const [saved] = useState(() => edits.get(src));
  const [shapes, setShapes] = useState<Shape[]>(saved?.shapes ?? []);
  const [ready, setReady] = useState(false);
  // Far taller than the pane, e.g. a whole page: shown at full width and
  // scrolled instead of shrunk to a sliver.
  const [tall, setTall] = useState(false);
  // onChange feeds the flattened image back as `src`; the base image must stay
  // the one under the marks, or the strokes would be drawn twice.
  const baseSrc = useRef(saved?.base ?? src);
  /** Key of this image's entry in `edits`: the flattened image last handed out. */
  const editKey = useRef(src);
  const changed = useRef(false);

  // Stroke width in image-pixel space, scaled to the image so it reads well on
  // both small and large screenshots.
  const strokeWidth = useCallback(() => {
    const c = canvasRef.current;
    return c ? Math.max(2, Math.round(c.width / 320)) : 3;
  }, []);

  const drawShape = (ctx: CanvasRenderingContext2D, s: Shape) => {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = s.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.type === 'pen') {
      const [first, ...rest] = s.points;
      if (!first) return;
      ctx.beginPath();
      ctx.moveTo(first.x, first.y);
      for (const pt of rest) ctx.lineTo(pt.x, pt.y);
      ctx.stroke();
    } else {
      const x = Math.min(s.start.x, s.end.x);
      const y = Math.min(s.start.y, s.end.y);
      const w = Math.abs(s.end.x - s.start.x);
      const h = Math.abs(s.end.y - s.start.y);
      if (s.type === 'redact') {
        // Opaque fill: the covered pixels are gone once the image is flattened.
        ctx.fillStyle = '#000';
        ctx.fillRect(x, y, w, h);
      } else ctx.strokeRect(x, y, w, h);
    }
  };

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imgRef.current;
    if (!canvas || !img) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    for (const s of shapes) drawShape(ctx, s);
    if (drawingRef.current) drawShape(ctx, drawingRef.current);
  }, [shapes]);

  // Load the image and size the canvas to its natural resolution.
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const area = areaRef.current;
        // shortcut: decided once at load, not on resize; both views stay usable.
        if (area && area.clientWidth > 0 && area.clientHeight > 0 && canvas.width > 0) {
          setTall(canvas.height / canvas.width > 2 * (area.clientHeight / area.clientWidth));
        }
      }
      setReady(true);
    };
    img.src = baseSrc.current;
  }, []);

  useEffect(() => {
    redraw();
  }, [redraw, ready]);

  // Hand the flattened image to the parent after the user changed the shapes.
  useEffect(() => {
    if (!ready || !changed.current) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    edits.delete(editKey.current);
    if (shapes.length > 0) edits.set(dataUrl, { base: baseSrc.current, shapes });
    editKey.current = dataUrl;
    onChange(dataUrl);
  }, [shapes, ready, onChange, edits]);

  // A tall image scrolls: one finger draws, two fingers scroll (as in the page
  // selection). Native and non-passive, React's touch listeners cannot cancel.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onTouchMove = (e: TouchEvent) => {
      if (drawingRef.current && e.cancelable) e.preventDefault();
    };
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => canvas.removeEventListener('touchmove', onTouchMove);
  }, []);

  const toCanvasCoords = (e: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  };

  // Drops the stroke in progress (second finger, or the browser took over).
  const discardStroke = () => {
    if (!drawingRef.current) return;
    drawingRef.current = null;
    redraw();
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!ready) return;
    if (e.isPrimary === false) return discardStroke();
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toCanvasCoords(e);
    const width = strokeWidth();
    drawingRef.current =
      tool === 'pen'
        ? { type: 'pen', color, width, points: [p] }
        : { type: tool, color, width, start: p, end: p };
    redraw();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const cur = drawingRef.current;
    if (!cur) return;
    const p = toCanvasCoords(e);
    if (cur.type === 'pen') cur.points.push(p);
    else cur.end = p;
    redraw();
  };

  const onPointerUp = () => {
    const cur = drawingRef.current;
    if (!cur) return;
    drawingRef.current = null;
    // Ignore zero-length pen strokes / zero-area rects.
    const meaningful =
      cur.type === 'pen'
        ? cur.points.length > 1
        : Math.abs(cur.end.x - cur.start.x) > 2 || Math.abs(cur.end.y - cur.start.y) > 2;
    if (meaningful) {
      changed.current = true;
      setShapes((prev) => [...prev, cur]);
    } else redraw();
  };

  const handleUndo = () => {
    changed.current = true;
    setShapes((prev) => prev.slice(0, -1));
  };
  const handleClear = () => {
    changed.current = true;
    setShapes([]);
  };

  const s = getStyles(primary, touch);

  return (
    <div style={s.root} role="group" aria-label={m.title}>
      <div style={s.toolbar}>
        <div style={s.group}>
          <button
            type="button"
            onClick={() => setTool('pen')}
            aria-pressed={tool === 'pen'}
            style={{ ...s.toolBtn, ...(tool === 'pen' ? s.toolBtnActive : {}) }}
            title={m.penTitle}
          >
            {m.pen}
          </button>
          <button
            type="button"
            onClick={() => setTool('rect')}
            aria-pressed={tool === 'rect'}
            style={{ ...s.toolBtn, ...(tool === 'rect' ? s.toolBtnActive : {}) }}
            title={m.rectTitle}
          >
            {m.rect}
          </button>
          <button
            type="button"
            onClick={() => setTool('redact')}
            aria-pressed={tool === 'redact'}
            style={{ ...s.toolBtn, ...(tool === 'redact' ? s.toolBtnActive : {}) }}
            title={m.redactTitle}
          >
            {m.redact}
          </button>
        </div>

        <div style={s.group}>
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={format(m.color, { color: c })}
              aria-pressed={color === c}
              style={{
                ...s.swatch,
                backgroundColor: c,
                outline: color === c ? '2px solid #fff' : '1px solid rgba(255,255,255,0.4)',
                outlineOffset: color === c ? '1px' : '0',
              }}
            />
          ))}
        </div>

        <div style={s.group}>
          <button
            type="button"
            onClick={handleUndo}
            disabled={shapes.length === 0}
            style={s.actionBtn}
            title={m.undoTitle}
          >
            {m.undo}
          </button>
          <button
            type="button"
            onClick={handleClear}
            disabled={shapes.length === 0}
            style={s.actionBtn}
            title={m.clearTitle}
          >
            {m.clear}
          </button>
        </div>
        {tall && touch && <span style={s.hint}>{m.scrollHint}</span>}
      </div>

      <div ref={areaRef} style={{ ...s.canvasArea, ...(tall ? s.canvasAreaTall : {}) }}>
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
          onPointerCancel={discardStroke}
          style={{ ...s.canvas, ...(tall ? s.canvasTall : {}) }}
          data-testid="feedback-annotator-canvas"
        />
      </div>
    </div>
  );
}

function getStyles(primary: string, touch: boolean) {
  const btnPadding = touch ? '10px 12px' : '6px 12px';
  const swatchSize = touch ? '30px' : '22px';
  return {
    root: {
      flex: 1,
      minHeight: 0,
      display: 'flex',
      flexDirection: 'column' as const,
      borderRadius: '8px',
      overflow: 'hidden',
      backgroundColor: '#0f172a',
    },
    toolbar: {
      display: 'flex',
      alignItems: 'center',
      gap: touch ? '8px 12px' : '16px',
      flexWrap: 'wrap' as const,
      padding: '8px 12px',
      backgroundColor: '#111827',
      borderBottom: '1px solid #374151',
    },
    group: { display: 'flex', alignItems: 'center', gap: '6px' },
    hint: { color: '#cbd5e1', fontSize: '12px' },
    toolBtn: {
      padding: btnPadding,
      borderRadius: '6px',
      border: '1px solid #374151',
      background: '#1f2937',
      color: '#f9fafb',
      cursor: 'pointer',
      fontSize: '13px',
      fontWeight: 500,
    },
    toolBtnActive: {
      // Shorthands like the base style: React drops a longhand on toggle-off,
      // which would also wipe the colour set by the shorthand.
      border: `1px solid ${primary}`,
      background: tint(primary, '#1f2937', 35),
      color: '#ffffff',
    },
    swatch: {
      width: swatchSize,
      height: swatchSize,
      borderRadius: '50%',
      border: 'none',
      cursor: 'pointer',
      padding: 0,
    },
    actionBtn: {
      padding: btnPadding,
      borderRadius: '6px',
      border: '1px solid #374151',
      background: '#1f2937',
      color: '#f9fafb',
      cursor: 'pointer',
      fontSize: '13px',
    },
    canvasArea: {
      flex: 1,
      minHeight: 0,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      padding: '12px',
    },
    // Top-aligned, or the part above the middle could not be scrolled to.
    canvasAreaTall: { overflow: 'auto', alignItems: 'flex-start' },
    canvas: {
      maxWidth: '100%',
      maxHeight: '100%',
      display: 'block',
      touchAction: 'none' as const,
      cursor: 'crosshair',
      boxShadow: '0 10px 40px rgba(0,0,0,0.5)',
      backgroundColor: '#fff',
    },
    // touch-action: scrolling is held back by the touchmove listener instead.
    canvasTall: { maxHeight: 'none', touchAction: 'auto' as const },
  };
}
