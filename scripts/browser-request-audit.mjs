// Playwright interception disables Chromium's HTTP cache. Observe requests for
// privacy checks and audit cached worker starts separately during offline tests.
export function observeRequests(context, record) {
  const pending = [];
  context.on('request', request => {
    const entry = { url: new URL(request.url()), method: request.method(), body: request.postData() };
    record.push(entry);
    pending.push(request.allHeaders().then(headers => { entry.headers = headers; }));
  });
  return () => Promise.all(pending);
}

export function offlineDataRequests(requests, offset) {
  // Chrome reports a request event even when it restarts a worker script from
  // HTTP cache. The browser is offline throughout this interval.
  return requests.slice(offset).filter(({ url }) => !/^\/assets\/[\w.-]+\.js$/.test(url.pathname)).map(({ url }) => url.pathname);
}
