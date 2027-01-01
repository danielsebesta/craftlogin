// Docs scrollspy: marks the navigation link of the section nearest the viewport
// activation line. Pure progressive enhancement: without JS the links still
// jump to their sections, nothing is hidden.
export const docsScrollspyScript = `
(() => {
  'use strict';
  const nav = document.querySelector('.side-nav');
  if (!(nav instanceof HTMLElement)) return;
  const links = [...nav.querySelectorAll('a[href^="#"]')].filter(
    (node) => node instanceof HTMLAnchorElement,
  );
  const sections = links
    .map((link) => document.getElementById(link.hash.slice(1)))
    .filter((node) => node instanceof HTMLElement);
  if (sections.length === 0) return;

  let currentId;
  const setCurrent = (id) => {
    if (id === currentId) return;
    currentId = id;
    links.forEach((link) => {
      if (link.hash !== '#' + id) {
        link.removeAttribute('aria-current');
        return;
      }
      link.setAttribute('aria-current', 'location');
      // On small screens the links are one scrollable row. Moving only that row keeps the
      // page still, which scrollIntoView does not promise.
      const row = nav.getBoundingClientRect();
      const item = link.getBoundingClientRect();
      nav.scrollLeft += item.left + item.width / 2 - (row.left + row.width / 2);
    });
  };

  const update = () => {
    const page = document.documentElement;
    // The last section can be too short to ever reach the line.
    const atEnd = window.scrollY + window.innerHeight >= page.scrollHeight - 2;
    const marker = window.innerHeight * 0.3;
    let current = sections[0];
    for (const section of sections) {
      if (atEnd || section.getBoundingClientRect().top <= marker) current = section;
    }
    setCurrent(current.id);
  };

  let ticking = false;
  addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        update();
      });
    },
    { passive: true },
  );
  addEventListener('hashchange', update);
  update();
})();
`;
