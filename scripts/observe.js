// Only injected by the development server. Never forward URLs, errors or user data.
(() => {
  const page = location.pathname.slice(1) || 'index.html';
  if (!/^[a-z-]+\.html$/.test(page)) return;
  function sample(metric, value) {
    const n = Math.max(0, Math.min(9999999, Math.round(value)));
    fetch('/__tally/sample/' + page + '/' + metric + '/' + n, {
      method: 'POST', headers: {'X-Tally-Monitor': '1'}, credentials: 'omit', keepalive: true
    }).catch(() => {});
  }
  window.addEventListener('error', () => sample('error', 1), true);
  window.addEventListener('unhandledrejection', () => sample('error', 1));
  window.addEventListener('tally:request', e => {
    sample(e.detail.failed ? 'apiFailure' : 'api', e.detail.ms);
  });
  function observe(type, onEntry) {
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes(type)) return;
    new PerformanceObserver(list => list.getEntries().forEach(onEntry)).observe({type, buffered: true});
  }
  observe('paint', entry => {
    if (entry.name === 'first-contentful-paint') sample('paint', entry.startTime);
  });
  observe('longtask', entry => { if (entry.duration > 100) sample('longTask', entry.duration); });
  window.addEventListener('load', () => {
    sample('load', performance.now());
    let last = 0;
    let timer;
    function measure() {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const root = document.documentElement;
        const pixels = root.scrollWidth - root.clientWidth;
        if (pixels > 1 && pixels !== last) sample('overflow', pixels);
        last = pixels;
      }, 200);
    }
    measure();
    window.addEventListener('resize', measure);
    new MutationObserver(measure).observe(document.body, {childList:true, subtree:true});
  });
})();
