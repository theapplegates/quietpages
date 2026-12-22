import type { SearchEntry } from "../pages/search-index.json";

export const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const tokenize = (text: string) => [...new Set(fold(text).match(/[\p{L}\p{N}]+/gu))];

async function fetchEntries(): Promise<SearchEntry[]> {
  const response = await fetch("/search-index.json");
  if (!response.ok) throw new Error(`Search index: ${response.status}`);
  return response.json();
}

export async function createSearch(
  entries: SearchEntry[] | Promise<SearchEntry[]> = fetchEntries(),
) {
  const [{ create, insertMultiple, search }, posts] = await Promise.all([
    import("@orama/orama"),
    entries,
  ]);

  const db = create({
    schema: {
      title: "string",
      category: "string",
      tags: "string[]",
      author: "string",
      excerpt: "string",
    } as const,
    components: {
      tokenizer: { language: "english", normalizationCache: new Map(), tokenize },
    },
    sort: { enabled: false },
  });
  await insertMultiple(
    db,
    posts.map((post) => ({ ...post, id: post.url })),
  );

  async function find(query: string) {
    // Orama's strict threshold requires every word in the same field. Intersect
    // per-word hits so a title and an author can satisfy one query together.
    const words = tokenize(query);
    const matches = new Map<string, { post: SearchEntry; score: number; count: number }>();
    for (const term of words) {
      const { hits } = await search<typeof db, SearchEntry>(db, {
        term,
        boost: { title: 8, category: 4, tags: 4, author: 2 },
        limit: posts.length,
      });
      if (!hits.length) return [];
      for (const { id, document, score } of hits) {
        const match = matches.get(id) ?? { post: document, score: 0, count: 0 };
        match.score += score;
        match.count++;
        matches.set(id, match);
      }
    }
    return [...matches.values()]
      .filter(({ count }) => count === words.length)
      .sort((a, b) => b.score - a.score || b.post.date.localeCompare(a.post.date))
      .map(({ post }) => post);
  }

  return { posts, find };
}

// The dialog and archive share one lazy index. A failed request can be retried.
let pending: ReturnType<typeof createSearch> | undefined;

export function loadSearch() {
  return (pending ??= createSearch().catch((error) => {
    pending = undefined;
    throw error;
  }));
}
