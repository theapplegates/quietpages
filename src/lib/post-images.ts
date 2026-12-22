import { parseFragment, type DefaultTreeAdapterTypes } from "parse5";

export interface PhotoReference {
  key: string;
  alt: string;
  title?: string;
  loading: "lazy" | "eager";
  fetchpriority?: "high";
}

// Markdown and MDX both emit HTML for custom tags. Only replace real image
// elements, leaving code examples and all other rendered markup untouched.
export function splitPostImages(html: string) {
  if (!html.includes("jimp:") && !html.includes("<jimp-picture")) return [html];

  const parts: (string | PhotoReference)[] = [];
  let offset = 0;
  function visit(node: DefaultTreeAdapterTypes.ParentNode) {
    for (const child of node.childNodes) {
      if (!("tagName" in child)) continue;
      if (child.tagName !== "img" && child.tagName !== "jimp-picture") {
        visit(child);
        continue;
      }

      const attrs = Object.fromEntries(child.attrs.map(({ name, value }) => [name, value]));
      if (child.tagName === "img" && !attrs.src?.startsWith("jimp:")) continue;
      const key = attrs.src?.replace(/^jimp:/, "");
      if (!key || !/^[a-zA-Z0-9-]+$/.test(key) || attrs.alt === undefined) {
        throw new Error("A Jimp photo needs a filename key and an alt attribute.");
      }
      const location = child.sourceCodeLocation!;
      if (child.tagName === "jimp-picture" && !location.endTag) {
        throw new Error(`Missing </jimp-picture> for ${key}`);
      }
      parts.push(html.slice(offset, location.startOffset), {
        key,
        alt: attrs.alt,
        title: attrs.title,
        loading: attrs.loading === "eager" ? "eager" : "lazy",
        fetchpriority: attrs.fetchpriority === "high" ? "high" : undefined,
      });
      offset = location.endOffset;
    }
  }
  visit(parseFragment(html, { sourceCodeLocationInfo: true }));
  parts.push(html.slice(offset));
  return parts;
}
