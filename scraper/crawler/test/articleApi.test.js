const assert = require("node:assert/strict");
const http = require("node:http");
const { test } = require("node:test");
const { createArticleApi } = require("../utils/articleApi.js");

for (const retryLimit of [0, 1]) {
  test(`429 pauses new requests with retry limit ${retryLimit}`, { timeout: 10000 }, async (t) => {
    let limitedAt;
    const requests = [];
    const server = http.createServer((request, response) => {
      const { searchParams } = new URL(request.url, "http://localhost");
      const page = searchParams.get("page");
      requests.push({ page, at: performance.now() });
      if (page === "First" && limitedAt === undefined) {
        limitedAt = performance.now();
        response.writeHead(429, { "Retry-After": "1" });
        response.end("plain text");
        return;
      }
      response.end(JSON.stringify({ outlinks: [] }));
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());

    const fetchArticle = createArticleApi(`http://127.0.0.1:${server.address().port}/`);
    const limited = fetchArticle("First", { retry: { limit: retryLimit } });
    const queued = new Promise((resolve) => {
      limited.on("response", (response) => {
        if (response.statusCode === 429) {
          // Let Got process the first response before submitting the queued article.
          setImmediate(() => resolve(fetchArticle("Second")));
        }
      });
    });
    if (retryLimit === 0) {
      await assert.rejects(limited, (error) => error.response?.statusCode === 429);
      await fetchArticle("First");
    } else {
      await limited;
    }
    await queued;

    assert.equal(requests.length, 3);
    for (const { at } of requests.slice(1)) {
      assert.ok(at - limitedAt >= 990, "request arrived before the shared cooldown elapsed");
    }
  });
}
