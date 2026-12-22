import React from 'react';
import { describe, test, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FeedbackProvider } from '../../src/components/FeedbackProvider.js';
import { FeedbackZone } from '../../src/components/FeedbackZone.js';
import { useFeedbackContext } from '../../src/context/FeedbackContext.js';

describe('FeedbackZone', () => {
  test('renders children', () => {
    render(
      <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook">
        <FeedbackZone id="test-zone" label="Test Zone">
          <p data-testid="child">Zone Content</p>
        </FeedbackZone>
      </FeedbackProvider>,
    );
    expect(screen.getByTestId('child')).toBeInTheDocument();
  });

  test('sets data-feedback-zone attribute', () => {
    render(
      <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook">
        <FeedbackZone id="nav" label="Navigation">
          <nav>Menu</nav>
        </FeedbackZone>
      </FeedbackProvider>,
    );
    expect(document.querySelector('[data-feedback-zone="nav"]')).toBeInTheDocument();
  });

  test('shows zone badge when zone is selected via click in zone mode', async () => {
    const user = userEvent.setup();
    render(
      <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook" selectionMode="zone">
        <FeedbackZone id="header" label="Header Area">
          <header data-testid="header-el">Header</header>
        </FeedbackZone>
      </FeedbackProvider>,
    );

    // Open via the hover trigger → pick a type
    await user.hover(screen.getByRole('button', { name: /open feedback/i }));
    await user.click(await screen.findByRole('button', { name: /feedback: bug/i }));
    // Click the zone
    await user.click(screen.getByTestId('header-el'));

    expect(screen.getByText(/Header Area/i)).toBeInTheDocument();
  });

  function Selected() {
    const { selectedZone, phase } = useFeedbackContext();
    return <output>{phase === 'form' && JSON.stringify(selectedZone)}</output>;
  }

  async function open(user: ReturnType<typeof userEvent.setup>) {
    await user.hover(screen.getByRole('button', { name: /open feedback/i }));
    await user.click(await screen.findByRole('button', { name: /feedback: bug/i }));
  }

  test.each(['zone', 'hybrid'] as const)(
    '%s mode: data-feedback-zone elements are outlined and selectable, innermost first',
    async (selectionMode) => {
      const user = userEvent.setup();
      const pageClick = vi.fn();
      render(
        <FeedbackProvider
          shadowDom={false}
          webhookUrl="http://test/webhook"
          selectionMode={selectionMode}
        >
          <div data-feedback-zone="outer" data-feedback-label="Outer">
            <div
              data-testid="inner"
              data-feedback-zone="inner"
              data-feedback-label="Inner"
              data-feedback-meta='{"team":"nav"}'
            >
              <button onClick={pageClick}>Page button</button>
            </div>
          </div>
          <Selected />
        </FeedbackProvider>,
      );
      await open(user);
      expect(screen.getByTestId('inner').style.outline).toContain('dashed');

      await user.click(screen.getByText('Page button'));
      expect(JSON.parse(screen.getByRole('status').textContent!)).toEqual({
        id: 'inner',
        label: 'Inner',
        meta: { team: 'nav' },
      });
      expect(pageClick).not.toHaveBeenCalled();
      expect(screen.getByTestId('inner').style.outline).toBe('');
    },
  );

  test('auto-discovery keeps the meta of a <FeedbackZone>', async () => {
    const user = userEvent.setup();
    render(
      <FeedbackProvider shadowDom={false} webhookUrl="http://test/webhook">
        <FeedbackZone id="nav" label="Nav" meta={{ team: 'nav' }}>
          Navigation
        </FeedbackZone>
        <Selected />
      </FeedbackProvider>,
    );
    await open(user);
    await user.click(screen.getByText('Navigation'));
    expect(JSON.parse(screen.getByRole('status').textContent!).meta).toEqual({ team: 'nav' });
  });
});
