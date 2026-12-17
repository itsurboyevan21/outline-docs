// Injected by the Mac app at the start of every page, the hosted editor
// included. It is the whole contract between the two: the web app knows
// nothing about the Mac app and needs no change to run in it.
(function () {
  if (window.top !== window || window.__OUTLINE_DOCS_DESKTOP__) {
    return;
  }
  window.__OUTLINE_DOCS_DESKTOP__ = true;

  const invoke = (cmd, args) => {
    const ipc = window.__TAURI_INTERNALS__;
    return ipc ? ipc.invoke(cmd, args).catch(() => undefined) : Promise.resolve();
  };
  const root = document.documentElement;

  // Lets a stylesheet adapt to the Mac app: `html.outline-docs-desktop`
  root.classList.add('outline-docs-desktop');

  // Focus mode. The web app marks it with `data-focus-mode="on"` on <html>
  // and asks the browser for the full screen, which a web view shows as a
  // page-sized overlay at best. Decline that request, the focus mode then
  // carries on "in the window", and put the real window in the native full
  // screen instead, its own space on macOS.
  root.requestFullscreen = () =>
    Promise.reject(new DOMException('Handled by the desktop app', 'NotSupportedError'));
  let focusOn = root.getAttribute('data-focus-mode') === 'on';
  new MutationObserver(() => {
    const on = root.getAttribute('data-focus-mode') === 'on';
    if (on !== focusOn) {
      focusOn = on;
      void invoke('set_fullscreen', { on });
    }
  }).observe(root, { attributes: true, attributeFilter: ['data-focus-mode'] });

  // Links. A web view has no tabs: what leaves the editor opens in the default
  // browser, and what would have opened a new tab of the editor opens here.
  const external = (url) =>
    url.origin !== window.location.origin && /^(https?|mailto):$/.test(url.protocol);

  document.addEventListener(
    'click',
    (event) => {
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!anchor || event.defaultPrevented || anchor.hasAttribute('download')) {
        return;
      }
      let url;
      try {
        url = new URL(anchor.getAttribute('href'), window.location.href);
      } catch {
        return;
      }
      if (external(url)) {
        event.preventDefault();
        void invoke('open_external', { url: url.href });
      } else if (anchor.target === '_blank' && /^https?:$/.test(url.protocol)) {
        event.preventDefault();
        window.location.assign(url.href);
      }
    },
    true,
  );

  const nativeOpen = window.open.bind(window);
  window.open = (target, ...rest) => {
    let url;
    try {
      url = new URL(String(target), window.location.href);
    } catch {
      return nativeOpen(target, ...rest);
    }
    if (external(url)) {
      void invoke('open_external', { url: url.href });
      return null;
    }
    if (/^https?:$/.test(url.protocol)) {
      window.location.assign(url.href);
      return window;
    }
    return nativeOpen(target, ...rest);
  };
})();
