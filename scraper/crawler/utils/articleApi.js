const got = require("got");
const { setTimeout: sleep } = require("node:timers/promises");

function retryAfterMs(value, now) {
  if (typeof value === "string") {
    if (/^\d+$/.test(value)) return Number(value) * 1000;
    const date = Date.parse(value);
    if (Number.isFinite(date)) return Math.max(0, date - now);
  }
  return 1000;
}

function createArticleApi(endpoint = "http://localhost:3001/") {
  let cooldownUntil = 0;

  return function fetchArticle(encodedPage, options = {}) {
    const url = new URL(endpoint);
    url.search += `${url.search ? "&" : "?"}page=${encodedPage}`;
    return got(url, {
      responseType: "json",
      ...options,
      retry: {
        ...options.retry,
        calculateDelay({ attemptCount, retryOptions, error, computedValue }) {
          if (error.response?.statusCode === 429) {
            // The shared deadline controls the delay for this retry and all other requests.
            return attemptCount <= retryOptions.limit ? 1 : 0;
          }
          return computedValue;
        },
      },
      hooks: {
        beforeRequest: [async () => {
          let remaining;
          while ((remaining = cooldownUntil - Date.now()) > 0) {
            await sleep(Math.min(remaining, 2 ** 31 - 1));
          }
        }],
        afterResponse: [(response) => {
          if (response.statusCode === 429) {
            const now = Date.now();
            cooldownUntil = Math.max(cooldownUntil, now + retryAfterMs(response.headers["retry-after"], now));
          }
          return response;
        }],
      },
    });
  };
}

module.exports = { createArticleApi };
