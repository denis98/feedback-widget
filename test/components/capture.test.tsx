import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FeedbackProvider } from '../../src/components/FeedbackProvider.js';
import { captureFullPage, captureScreenshot } from '../../src/utils/screenshot.js';

vi.mock('../../src/utils/screenshot.js', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../src/utils/screenshot.js')>()),
  captureScreenshot: vi.fn(),
  captureFullPage: vi.fn(),
  // jsdom lays nothing out: say the page scrolls, so "Whole page" is offered.
  findPageScroller: () => document.documentElement,
}));

const SHOT = 'data:image/png;base64,U0hPVA==';

async function openSelection(user: ReturnType<typeof userEvent.setup>) {
  render(
    <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook" screenshot>
      <div>App Content</div>
    </FeedbackProvider>,
  );
  await user.hover(screen.getByRole('button', { name: /open feedback/i }));
  await user.click(await screen.findByRole('button', { name: /feedback: bug/i }));
}

describe('capture', () => {
  beforeEach(() => {
    vi.mocked(captureScreenshot).mockReset();
    vi.mocked(captureFullPage).mockReset();
  });

  test.each(['Cancel button', 'Escape'])(
    'a slow capture can be left with the %s; its late image is dropped',
    async (how) => {
      let finish!: (dataUrl: string) => void;
      vi.mocked(captureScreenshot).mockReturnValue(new Promise((resolve) => (finish = resolve)));
      const user = userEvent.setup();
      await openSelection(user);
      await user.click(screen.getByRole('button', { name: /whole screen/i }));

      expect(screen.getByRole('status')).toHaveTextContent(/capturing screenshot/i);
      if (how === 'Escape') await user.keyboard('{Escape}');
      else await user.click(screen.getByRole('button', { name: /cancel/i }));

      // On to the form: the feedback can still be written and sent.
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(vi.mocked(captureScreenshot).mock.calls[0]?.[0]?.signal?.aborted).toBe(true);
      await act(async () => finish(SHOT));
      expect(screen.queryByRole('button', { name: /show screenshot 1/i })).not.toBeInTheDocument();
    },
  );

  test('a failed capture is announced in the dialog', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(captureScreenshot).mockRejectedValue(new Error('tainted canvas'));
    const user = userEvent.setup();
    await openSelection(user);
    await user.click(screen.getByRole('button', { name: /whole screen/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/could not be taken/i);

    // The next capture works: the notice is gone.
    vi.mocked(captureScreenshot).mockResolvedValue(SHOT);
    await user.click(screen.getAllByRole('button', { name: /capture screenshot/i })[0]!);
    await user.click(screen.getByRole('button', { name: /whole screen/i }));
    expect(await screen.findByRole('button', { name: /show screenshot 1/i })).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('a page too long for one image says that only a part was captured', async () => {
    vi.mocked(captureFullPage).mockImplementation(async (options) => {
      options?.onPartial?.();
      return SHOT;
    });
    const user = userEvent.setup();
    await openSelection(user);
    await user.click(screen.getByRole('button', { name: /whole page/i }));

    expect(await screen.findByRole('button', { name: /show screenshot 1/i })).toBeInTheDocument();
    expect(screen.getByText(/too long for one image/i)).toBeInTheDocument();
  });
});
