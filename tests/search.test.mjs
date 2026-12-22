import assert from "node:assert/strict";
import test from "node:test";
import { createSearch, loadSearch } from "../src/lib/search.ts";

const post = {
  url: "/blog/book/",
  title: "A quiet café",
  category: "Field Notes",
  author: "Renée Miller",
  excerpt: "Two chapters before breakfast",
  tags: ["Books", "Travel"],
  date: "2026-06-01",
  dateLabel: "Jun 1, 2026",
};

test("prefixes can match across fields, ignoring accents and repeated words", async () => {
  const index = await createSearch([post]);
  const result = await index.find("CAFE renée, trav break field café");
  assert.deepEqual(
    result.map(({ url }) => url),
    [post.url],
  );
  for (const query of ["quiet missing", "!!!", "2026", "blog"]) {
    assert.deepEqual(await index.find(query), []);
  }
});

test("the archive can use every match, with boosted titles and recent posts first on ties", async () => {
  const posts = Array.from({ length: 16 }, (_, i) => ({
    ...post,
    // Equal document frequency in both fields isolates Orama's title boost.
    ...(i % 2 === 0 ? { title: "Morning", excerpt: "A quiet café" } : {}),
    url: `/blog/post-${i}/`,
    date: `2026-04-${i + 10}`,
  }));
  const index = await createSearch(posts);
  const hits = await index.find("quiet");
  assert.equal(hits.length, 16);
  assert.equal(hits[0].url, posts.at(-1).url);
  assert.equal(hits.at(-1).url, posts[0].url);
});

test("both searches share a single request and can retry after a failure", async (t) => {
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json([post]));
  fetch.mock.mockImplementationOnce(async () => new Response(null, { status: 503 }));
  await assert.rejects(loadSearch(), /503/);
  const [dialog, archive] = await Promise.all([loadSearch(), loadSearch()]);
  assert.equal(dialog, archive);
  assert.equal(fetch.mock.callCount(), 2);
  assert.deepEqual(dialog.posts, [post]);
});
