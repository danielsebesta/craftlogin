import { uiBaseStyles } from './ui/base.js';
import { uiControlStyles } from './ui/controls.js';
import { signInSurfaceStyles } from './ui/surface.js';

export const interactionStyles = `${uiBaseStyles}${uiControlStyles}${signInSurfaceStyles}`;

export const interactionScript = `
(() => {
  'use strict';

  document.querySelectorAll('[data-go-back]').forEach((element) => {
    if (!(element instanceof HTMLButtonElement)) return;
    element.hidden = false;
    element.closest('[hidden]')?.removeAttribute('hidden');
    element.addEventListener('click', () => {
      window.history.back();
    });
  });

  // One chain of checks serves the whole page, whichever method the player opened.
  const watch = (root) => {
    const statusUrl = root.dataset.statusUrl;
    const maximumAttempts = Number.parseInt(root.dataset.maximumAttempts, 10);
    const regions = [...root.querySelectorAll('[data-status-region]')];
    let attempts = 0;
    let delay = 2000;
    let started = false;
    let checking = false;
    let ended = false;
    let timer;

    const show = (state) => {
      regions.forEach((region) => {
        const message = region.querySelector('[data-status-message]');
        const text = region.dataset[state + 'Message'];
        // Writing the same text again would make a screen reader repeat it.
        if (message.textContent !== text) message.textContent = text;
        message.dataset.state = state;
      });
      root.querySelectorAll('[data-show-on]').forEach((element) => {
        element.hidden = element.dataset.showOn !== state;
      });
      root.querySelectorAll('[data-hide-on]').forEach((element) => {
        element.hidden = element.dataset.hideOn === state;
      });
    };

    // The server decides what comes next: the shared confirm/not-you screen, or the page that
    // says the request is over. Completing the sign-in always needs an explicit click there.
    const reopen = () => {
      ended = true;
      window.location.replace(window.location.pathname);
    };

    const check = async () => {
      const response = await window.fetch(statusUrl, { cache: 'no-store', credentials: 'same-origin', headers: { accept: 'application/json' }, signal: AbortSignal.timeout?.(20000) });
      if (response.status === 404 || response.status === 409 || response.status === 410) {
        reopen();
        return;
      }
      if (!response.ok) {
        show('network');
        return;
      }
      const { status } = await response.json();
      show(status === 'verified' || status === 'expired' ? status : 'pending');
      if (status === 'verified') reopen();
      if (status === 'expired') ended = true;
    };

    const poll = async () => {
      if (checking || ended) return;
      window.clearTimeout(timer);
      checking = true;
      attempts += 1;
      try {
        await check();
      } catch {
        show('network');
      }
      checking = false;
      if (ended) return;
      if (attempts >= maximumAttempts) {
        ended = true;
        show('stopped');
        return;
      }
      timer = window.setTimeout(poll, delay);
      delay = Math.min(Math.round(delay * 1.2), 10000);
    };

    // Coming back from the game should not wait for the next slot. poll() replaces the
    // pending timer, so there is still one chain, and each check counts as an attempt.
    const checkNow = () => {
      if (started && document.visibilityState === 'visible') void poll();
    };
    window.addEventListener('focus', checkNow);
    document.addEventListener('visibilitychange', checkNow);

    const start = () => {
      const choices = [...root.querySelectorAll('[data-method-choice]')];
      const panel = choices.length === 0
        ? root
        : choices.find((choice) => choice.checked)?.closest('.method-item');
      if (started || !panel?.querySelector('[data-status-region]')) return;
      started = true;
      timer = window.setTimeout(poll, delay);
    };
    root.addEventListener('change', start);
    // A browser can restore the chosen method without a change event.
    window.addEventListener('pageshow', start);
    start();
  };

  document.querySelectorAll('[data-status-url]').forEach(watch);

  document.querySelectorAll('[data-skin-lookup]').forEach((form) => {
    const input = form.querySelector('[data-skin-username]');
    const result = form.querySelector('[data-skin-lookup-result]');
    const status = form.querySelector('[data-skin-lookup-status]');
    const avatar = form.querySelector('[data-skin-avatar]');
    let timer;
    let controller;
    const show = (text, uuid) => {
      result.hidden = text === undefined;
      status.textContent = text ?? '';
      avatar.hidden = uuid === undefined;
      if (uuid !== undefined) avatar.src = form.dataset.avatarUrlTemplate.replace('{uuid}', encodeURIComponent(uuid));
    };
    // Only a preview: the server checks the name again and explains what is wrong with it.
    const lookup = async (username) => {
      controller = new AbortController();
      try {
        const response = await window.fetch(form.dataset.lookupUrl + '?username=' + encodeURIComponent(username), { cache: 'no-store', credentials: 'same-origin', headers: { accept: 'application/json' }, signal: controller.signal });
        if (!response.ok) throw new Error('lookup');
        const player = await response.json();
        if (player.found === true) show(form.dataset.lookupFoundMessage, player.uuid);
        else show(form.dataset.lookupNotFoundMessage);
      } catch (error) {
        if (error?.name !== 'AbortError') show(form.dataset.lookupUnavailableMessage);
      }
    };
    input.addEventListener('input', () => {
      window.clearTimeout(timer);
      controller?.abort();
      const username = input.value.trim();
      if (!/^[A-Za-z0-9_]{3,16}$/.test(username)) {
        show();
        return;
      }
      timer = window.setTimeout(() => { void lookup(username); }, 450);
    });
  });
})();
`;
