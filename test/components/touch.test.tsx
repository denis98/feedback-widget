import React from 'react';
import { describe, test, expect } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { FeedbackProvider } from '../../src/components/FeedbackProvider.js';
import { useFeedbackContext } from '../../src/context/FeedbackContext.js';

function Open() {
  const { openWidget } = useFeedbackContext();
  return <button onClick={openWidget}>open</button>;
}

function startSelecting() {
  render(
    <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook">
      <Open />
      <p>Page</p>
    </FeedbackProvider>,
  );
  act(() => screen.getByText('open').click());
}

// jsdom has no PointerEvent: a MouseEvent carries the coordinates.
function pointer(type: string, x: number, y: number, isPrimary = true) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(e, 'isPrimary', { value: isPrimary });
  act(() => void screen.getByText('Page').dispatchEvent(e));
}

/** Returns whether the page was kept from scrolling. */
function touchMove() {
  const e = new Event('touchmove', { bubbles: true, cancelable: true });
  screen.getByText('Page').dispatchEvent(e);
  return e.defaultPrevented;
}

describe('touch selection', () => {
  test('one finger draws a region without scrolling the page', async () => {
    startSelecting();
    expect(touchMove()).toBe(false);
    pointer('pointerdown', 10, 10);
    expect(touchMove()).toBe(true);
    pointer('pointermove', 110, 90);
    pointer('pointerup', 110, 90);
    await waitFor(() => expect(screen.getByRole('dialog')).toBeInTheDocument());
    expect(touchMove()).toBe(false);
  });

  test('a second finger leaves the gesture to the browser', () => {
    startSelecting();
    pointer('pointerdown', 10, 10);
    pointer('pointerdown', 60, 10, false);
    expect(touchMove()).toBe(false);
    pointer('pointermove', 110, 90);
    pointer('pointerup', 110, 90);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a cancelled pointer ends the drag', () => {
    startSelecting();
    pointer('pointerdown', 10, 10);
    pointer('pointercancel', 10, 10);
    expect(touchMove()).toBe(false);
  });
});
