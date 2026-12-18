/** Scroll behaviour for staff screens. Reduced motion jumps instead of sliding. */
export function adminScrollBehavior(): ScrollBehavior {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'auto';
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
}

export function revealAdminTarget(target: HTMLElement | null, focus = false) {
  if (!target) return;
  target.scrollIntoView({ behavior: adminScrollBehavior(), block: 'start' });
  if (focus) target.focus({ preventScroll: true });
}

/** The list row or card that is actually on screen. Mobile cards and the table share an id. */
export function visibleAdminRow(anchorId: string): HTMLElement | null {
  const safe =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
      ? CSS.escape(anchorId)
      : anchorId.replace(/["\\]/g, '');
  const nodes = Array.from(document.querySelectorAll<HTMLElement>(`[data-admin-row="${safe}"]`));
  return nodes.find((node) => node.getClientRects().length > 0) ?? nodes[0] ?? null;
}

export function backToAdminList(anchorId: string) {
  revealAdminTarget(visibleAdminRow(anchorId));
}
