// Landing-page avatar lookup: retargets showcase images at the entered player.
// A view that fails to load is hidden, and the caption says so once all of them fail.
export const avatarLookupScript = `
(() => {
  'use strict';
  const form = document.querySelector('[data-avatar-lookup]');
  if (!(form instanceof HTMLFormElement)) return;
  const input = form.querySelector('input[name="player"]');
  const caption = form.querySelector('[data-avatar-caption]');
  if (!(input instanceof HTMLInputElement) || !(caption instanceof HTMLElement)) return;
  const images = [...document.querySelectorAll('[data-avatar-view]')].filter(
    (node) => node instanceof HTMLImageElement,
  );
  let player = input.placeholder;

  const settle = (image, failed) => {
    const card = image.closest('li');
    if (card === null) return;
    card.hidden = failed;
    const empty = images.every((node) => node.closest('li')?.hidden === true);
    const text = empty
      ? caption.dataset.emptyMessage ?? ''
      : (caption.dataset.captionTemplate ?? '').replaceAll('{player}', player);
    // The caption is a live region, so it changes only when there is something new to say.
    if (caption.textContent !== text) caption.textContent = text;
  };
  images.forEach((image) => {
    image.addEventListener('error', () => {
      settle(image, true);
    });
    image.addEventListener('load', () => {
      settle(image, false);
    });
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    player = input.value.trim() === '' ? input.placeholder : input.value.trim();
    images.forEach((image) => {
      const next = '/api/avatars/' + encodeURIComponent(player) + '/' + image.dataset.avatarView;
      if (!image.src.endsWith(next)) image.src = next;
    });
  });
})();
`;
