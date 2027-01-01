// The one script behind every `renderCopyButton` on a page.
export const copyButtonScript = `
(() => {
  'use strict';
  // An insecure origin or an old browser has no clipboard, so the buttons stay hidden.
  if (navigator.clipboard === undefined) return;

  // The label of a focused button is not read again when it changes, a live region is.
  const announcer = document.createElement('p');
  announcer.className = 'visually-hidden';
  announcer.setAttribute('role', 'status');
  document.body.append(announcer);

  document.querySelectorAll('[data-copy-target]').forEach((button) => {
    if (!(button instanceof HTMLButtonElement)) return;
    const target = document.querySelector(button.dataset.copyTarget);
    if (target === null) return;
    const label = button.querySelector('[data-copy-text]');
    const idle = button.querySelector('[data-copy-idle]');
    const done = button.querySelector('[data-copy-done]');
    let timer;

    const show = (state) => {
      idle?.toggleAttribute('hidden', state === 'copied');
      done?.toggleAttribute('hidden', state !== 'copied');
      label?.replaceChildren(button.dataset[state + 'Label']);
    };

    const copy = async () => {
      let state = 'copied';
      try {
        await navigator.clipboard.writeText(target.textContent);
        announcer.textContent = button.dataset.copiedLabel ?? '';
      } catch {
        // A refused write leaves the text selected, so it can still be copied by hand. Text
        // inside a closed <details> cannot be selected.
        state = 'failed';
        target.closest('details')?.setAttribute('open', '');
        window.getSelection()?.selectAllChildren(target);
        announcer.textContent = button.dataset.failedMessage ?? '';
      }
      show(state);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        show('copy');
        announcer.textContent = '';
      }, 2000);
    };

    button.addEventListener('click', () => {
      void copy();
    });
    button.hidden = false;
  });
})();
`;
