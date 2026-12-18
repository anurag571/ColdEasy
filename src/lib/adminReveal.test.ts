/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adminScrollBehavior, backToAdminList, revealAdminTarget } from './adminReveal';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('admin reveal', () => {
  it('uses a smooth scroll unless the staff member asked for reduced motion', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion') ? false : false,
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    expect(adminScrollBehavior()).toBe('smooth');

    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }));
    expect(adminScrollBehavior()).toBe('auto');
  });

  it('scrolls the target into view and can move focus there', () => {
    const target = document.createElement('h2');
    target.tabIndex = -1;
    document.body.append(target);
    const scroll = vi.fn();
    const focus = vi.fn();
    target.scrollIntoView = scroll;
    target.focus = focus;
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      media: '',
      addEventListener() {},
      removeEventListener() {},
    }));
    revealAdminTarget(target, true);
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    target.remove();
  });

  it('scrolls back to the visible list row', () => {
    const hidden = document.createElement('article');
    hidden.dataset.adminRow = 'lead-1';
    const shown = document.createElement('tr');
    shown.dataset.adminRow = 'lead-1';
    document.body.append(hidden, shown);
    hidden.getClientRects = () => [] as unknown as DOMRectList;
    shown.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList;
    const scroll = vi.fn();
    shown.scrollIntoView = scroll;
    vi.stubGlobal('matchMedia', () => ({
      matches: true,
      media: '',
      addEventListener() {},
      removeEventListener() {},
    }));
    backToAdminList('lead-1');
    expect(scroll).toHaveBeenCalledWith({ behavior: 'auto', block: 'start' });
    hidden.remove();
    shown.remove();
  });
});
