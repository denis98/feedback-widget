import React from 'react';
import { afterEach, expect, test, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FeedbackProvider } from '../../src/components/FeedbackProvider.js';

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'mediaDevices');
});

test('Pixel-perfect asks once for several feedbacks; unticking ends the share', async () => {
  const track = { readyState: 'live', stop: vi.fn(() => (track.readyState = 'ended')) };
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const getDisplayMedia = vi.fn(async () => stream);
  Object.defineProperty(navigator, 'mediaDevices', {
    value: { getDisplayMedia },
    configurable: true,
  });
  vi.stubGlobal(
    'ImageCapture',
    class {
      grabFrame = async () => ({ width: 10, height: 10 });
    },
  );
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
    fillRect: () => {},
  } as unknown as CanvasRenderingContext2D);
  const png = vi
    .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
    .mockReturnValue('data:image/png;base64,TAB');

  const user = userEvent.setup();
  render(
    <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook" screenshot>
      <div>App Content</div>
    </FeedbackProvider>,
  );
  const open = async () => {
    await user.hover(screen.getByRole('button', { name: /open feedback/i }));
    await user.click(await screen.findByRole('button', { name: /feedback: bug/i }));
    return screen.getByRole('checkbox', { name: /pixel-perfect/i });
  };

  await user.click(await open());
  for (let i = 0; i < 2; i++) {
    if (i > 0) expect(await open()).toBeChecked();
    await user.click(screen.getByRole('button', { name: /whole screen/i }));
    await screen.findByRole('button', { name: /show screenshot 1/i });
    await user.click(screen.getByRole('button', { name: /^close feedback$/i }));
    await user.click(await screen.findByRole('button', { name: /^discard/i }));
  }
  expect(getDisplayMedia).toHaveBeenCalledOnce();
  expect(track.stop).not.toHaveBeenCalled();

  await user.click(await open());
  expect(track.stop).toHaveBeenCalledOnce();
  canvas.mockRestore();
  png.mockRestore();
});
