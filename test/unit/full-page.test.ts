import { afterEach, describe, expect, it } from 'vitest';
import {
  findPageScroller,
  fullPageScale,
  fullPageWindow,
  maxFullPageHeight,
  MAX_FULL_PAGE_AREA,
  MAX_FULL_PAGE_EDGE,
} from '../../src/utils/screenshot.js';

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

  it('never shrinks what fits the height limit below 1:1', () => {
    for (const width of [375, 1280, 2560]) {
      const height = maxFullPageHeight(width);
      expect(fullPageScale(width, height, 3)).toBeGreaterThanOrEqual(1);
      expect(width * height).toBeLessThanOrEqual(MAX_FULL_PAGE_AREA);
      expect(height).toBeLessThanOrEqual(MAX_FULL_PAGE_EDGE);
    }
  });
});

describe('fullPageWindow', () => {
  it('takes the whole page when it fits', () => {
    expect(fullPageWindow(5000, 800, 2000, 13000)).toEqual({ start: 0, size: 5000 });
  });

  it('centres a too long page on what is visible, within the page', () => {
    expect(fullPageWindow(50000, 800, 0, 13000)).toEqual({ start: 0, size: 13000 });
    expect(fullPageWindow(50000, 800, 20000, 13000)).toEqual({ start: 13900, size: 13000 });
    expect(fullPageWindow(50000, 800, 49200, 13000)).toEqual({ start: 37000, size: 13000 });
  });
});
