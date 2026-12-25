import React from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import {
  ScreenshotAnnotator,
  type ScreenshotEdit,
} from '../../src/components/ScreenshotAnnotator.js';
import { builtinMessages } from '../../src/i18n.js';

/** Sources of the images the editor loaded, in order. */
const loaded: string[] = [];

beforeEach(() => {
  loaded.length = 0;
  // jsdom neither loads images nor draws on a canvas.
  vi.stubGlobal(
    'Image',
    class {
      onload: (() => void) | null = null;
      naturalWidth = 400;
      naturalHeight = 300;
      set src(value: string) {
        loaded.push(value);
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  HTMLElement.prototype.setPointerCapture ??= () => {};
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    new Proxy({}, { get: () => () => {} }) as unknown as CanvasRenderingContext2D,
  );
  let flattened = 0;
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(
    () => `data:flat-${++flattened}`,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('marks can still be undone after showing another image in between', async () => {
  const edits = new Map<string, ScreenshotEdit>();
  const onChange = vi.fn();
  const editor = (src: string) => (
    <ScreenshotAnnotator
      src={src}
      primary="#2563eb"
      messages={builtinMessages.en}
      edits={edits}
      onChange={onChange}
    />
  );

  const first = render(editor('data:original'));
  await act(async () => {}); // image "loaded"
  const canvas = screen.getByTestId('feedback-annotator-canvas');
  fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10 });
  fireEvent.pointerMove(canvas, { clientX: 40, clientY: 30 });
  fireEvent.pointerUp(canvas);
  expect(onChange).toHaveBeenLastCalledWith('data:flat-1');

  // The dialog remounts the editor per image: away and back to the marked one.
  first.unmount();
  render(editor('data:flat-1'));
  await act(async () => {});
  // Drawn on the image under the marks, not on the flattened one.
  expect(loaded).toEqual(['data:original', 'data:original']);

  const undo = screen.getByRole('button', { name: /undo/i });
  expect(undo).toBeEnabled();
  fireEvent.click(undo);
  expect(onChange).toHaveBeenLastCalledWith('data:flat-2');
  expect(edits.size).toBe(0);
});
