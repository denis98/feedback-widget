import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FeedbackProvider } from '../../src/components/FeedbackProvider.js';

function renderWidget(props: Partial<Parameters<typeof FeedbackProvider>[0]> = {}) {
  return render(
    <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook" screenshot {...props}>
      <div>App Content</div>
    </FeedbackProvider>,
  );
}

async function openSelection(user: ReturnType<typeof userEvent.setup>) {
  await user.hover(screen.getByRole('button', { name: /open feedback/i }));
  await user.click(await screen.findByRole('button', { name: /feedback: bug/i }));
}

// One second per step: each step's timeout is scheduled after React re-renders.
async function tick(seconds: number) {
  for (let i = 0; i < seconds; i++) await act(() => vi.advanceTimersByTimeAsync(1000));
}

describe('capture timer', () => {
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  test('counts down, keeps the page usable, then captures into the form', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const onPageClick = vi.fn();
    render(
      <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook" screenshot>
        <button onClick={onPageClick}>Actions</button>
      </FeedbackProvider>,
    );
    await openSelection(user);
    expect(screen.getByText(/menu or tooltip disappears/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /with timer \(3 s\)/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/capturing in 3/i);

    // No selection overlay during the countdown: the page receives the click.
    await user.click(screen.getByRole('button', { name: 'Actions' }));
    expect(onPageClick).toHaveBeenCalledOnce();

    await tick(1);
    expect(screen.getByRole('status')).toHaveTextContent(/capturing in 2/i);
    await tick(2);
    expect(await screen.findByRole('button', { name: /show screenshot 1/i })).toBeInTheDocument();
  });

  test('keeps counting while the host app re-renders with new prop objects', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const app = (n: number) => (
      <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook" screenshot mask={['.x']}>
        <div>App {n}</div>
      </FeedbackProvider>
    );
    const { rerender } = render(app(0));
    await openSelection(user);
    await user.click(screen.getByRole('button', { name: /with timer \(3 s\)/i }));

    // An inline `mask` array is a new one on every render of the host.
    for (let n = 1; n <= 8; n++) {
      await act(() => vi.advanceTimersByTimeAsync(400));
      rerender(app(n));
    }
    expect(await screen.findByRole('button', { name: /show screenshot 1/i })).toBeInTheDocument();
  });

  test('Escape during the countdown returns to the selection bar', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWidget();
    await openSelection(user);
    await user.click(screen.getByRole('button', { name: /with timer/i }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /whole screen/i })).toBeInTheDocument();
    await tick(4);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('started from the empty form, cancelling goes back to the form with its draft', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWidget();
    await openSelection(user);
    await user.click(screen.getByRole('button', { name: /without screenshot/i }));
    await user.type(screen.getByLabelText(/title/i), 'Menu bug');

    await user.click(screen.getByRole('button', { name: /with timer \(3 s\)/i }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^cancel$/i }));

    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByLabelText(/title/i)).toHaveValue('Menu bug');
  });

  test('expert view: shortcuts without a click and a selectable countdown', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderWidget({ captureUi: 'expert' });

    // Alt+Shift+T from idle starts the countdown straight away.
    fireEvent.keyDown(window, { code: 'KeyT', key: 'T', altKey: true, shiftKey: true });
    expect(screen.getByRole('status')).toHaveTextContent(/capturing in 3/i);
    expect(screen.queryByText(/now open the menu/i)).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    // The bar offers the countdown length, no help bubble.
    await openSelection(user);
    expect(screen.queryByText(/menu or tooltip disappears/i)).not.toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox', { name: /countdown length/i }), '5');
    await user.click(screen.getByRole('button', { name: /^timer/i }));
    expect(screen.getByRole('status')).toHaveTextContent(/capturing in 5/i);
    fireEvent.keyDown(document, { key: 'Escape' });

    // Alt+Shift+S captures the viewport right away.
    fireEvent.keyDown(window, { code: 'KeyS', key: 'S', altKey: true, shiftKey: true });
    expect(await screen.findByRole('button', { name: /show screenshot 1/i })).toBeInTheDocument();
  });

  test('simple view ignores the shortcuts', () => {
    renderWidget();
    fireEvent.keyDown(window, { code: 'KeyT', key: 'T', altKey: true, shiftKey: true });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
