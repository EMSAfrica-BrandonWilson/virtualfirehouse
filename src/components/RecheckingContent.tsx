import React, { useLayoutEffect, useRef } from 'react';

const dialogInertState = new WeakMap<HTMLDialogElement, { count: number; wasInert: boolean }>();

export const RecheckingContent: React.FC<{ checking: boolean; children: React.ReactNode }> = ({ checking, children }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const supportsInert = typeof HTMLElement !== 'undefined' && 'inert' in HTMLElement.prototype;
  const hidden = checking && !supportsInert;

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!checking || !supportsInert || !container) return;

    const dialogs = new Set<HTMLDialogElement>();
    const disableDialogs = () => {
      container.querySelectorAll('dialog').forEach(dialog => {
        if (dialogs.has(dialog)) return;
        dialogs.add(dialog);
        const state = dialogInertState.get(dialog);
        if (state) {
          state.count++;
        } else {
          dialogInertState.set(dialog, { count: 1, wasInert: dialog.hasAttribute('inert') });
          dialog.setAttribute('inert', '');
        }
      });
    };
    disableDialogs();
    const observer = new MutationObserver(disableDialogs);
    observer.observe(container, { childList: true, subtree: true });
    return () => {
      observer.disconnect();
      dialogs.forEach(dialog => {
        const state = dialogInertState.get(dialog);
        if (state && --state.count === 0) {
          if (!state.wasInert) dialog.removeAttribute('inert');
          dialogInertState.delete(dialog);
        }
      });
    };
  }, [checking, supportsInert]);

  return <div
    hidden={hidden}
    aria-hidden={hidden ? 'true' : undefined}
    ref={element => {
      containerRef.current = element;
      element?.toggleAttribute('inert', checking && supportsInert);
    }}
  >{children}</div>;
};
