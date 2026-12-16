import { afterEach, describe, expect, it } from 'vitest';
import { findPageScroller, fullPageScale, MAX_FULL_PAGE_EDGE } from '../../src/utils/screenshot.js';

function scroller(client: { w: number; h: number }, scrollHeight: number, overflowY = 'auto') {
  const el = document.createElement('main');
  el.style.overflowY = overflowY;
  Object.defineProperty(el, 'clientWidth', { value: client.w });
  Object.defineProperty(el, 'clientHeight', { value: client.h });
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight });
  document.body.appendChild(el);
  return el;
}

describe('findPageScroller', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('picks the large scroll container of an app shell', () => {
    scroller({ w: 200, h: 200 }, 900); // small list: not the page
    const main = scroller({ w: window.innerWidth, h: window.innerHeight - 70 }, 3000);
    expect(findPageScroller()).toBe(main);
  });

  it('ignores containers that do not scroll or are not scrollable', () => {
    scroller({ w: window.innerWidth, h: window.innerHeight }, window.innerHeight);
    scroller({ w: window.innerWidth, h: window.innerHeight }, 5000, 'hidden');
    expect(findPageScroller()).toBeNull();
  });
});

describe('fullPageScale', () => {
  it('keeps the device pixel ratio for normal pages', () => {
    expect(fullPageScale(1280, 3000, 2)).toBe(2);
  });

  it('scales very long pages down to the canvas limit', () => {
    const s = fullPageScale(1280, 20000, 2);
    expect(20000 * s).toBeLessThanOrEqual(MAX_FULL_PAGE_EDGE);
  });
});
