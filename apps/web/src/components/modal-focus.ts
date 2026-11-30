export interface FocusableElement {
  focus(): void;
}

export interface FocusableContainer {
  querySelector(selector: string): FocusableElement | null;
}

/**
 * Pick the initial focus target when a modal opens:
 * 1) an enabled form input inside the modal body (never the header close button),
 * 2) any enabled interactive element inside the modal body,
 * 3) the fallback element (typically the header close button) when the body has none.
 */
export function pickModalFocusTarget(
  body: FocusableContainer | null | undefined,
  fallback: FocusableElement | null | undefined,
): FocusableElement | null {
  if (body) {
    const field = body.querySelector('input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [contenteditable="true"]');
    if (field) return field;
    const action = body.querySelector('button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])');
    if (action) return action;
  }
  return fallback ?? null;
}

