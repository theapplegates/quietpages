import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import { createJimp } from "@jimp/core";
import avif from "@jimp/wasm-avif";
import jxl from "@jimp/wasm-jxl";
import webp from "@jimp/wasm-webp";
import { defaultFormats } from "jimp";
import { parse } from "parse5";

const Jimp = createJimp({ formats: [...defaultFormats, jxl, avif, webp] });
const manifest = JSON.parse(await readFile("src/data/jimp-generated.json", "utf8"));
const files = new Map();
for (const [path, original] of Object.entries(manifest)) {
  assert.equal((await stat(path)).size, original.bytes, path);
  for (const file of original.variants) {
    if (files.has(file.path)) continue; // Multiple posts can share a photo.
    const bytes = await readFile("dist" + file.path);
    assert.equal(bytes.length, file.bytes, file.path);
    const image = await Jimp.fromBuffer(bytes);
    assert.equal(
      image.mime,
      file.format === "jpg" ? "image/jpeg" : "image/" + file.format,
      file.path,
    );
    assert.equal(image.width, file.width, file.path);
    assert.equal(image.height, file.height, file.path);
    assert(
      file.width <= Math.min(1920, original.width) && file.height <= original.height,
      file.path,
    );
    files.set(file.path, file);
  }
}
assert(files.size, "No images found. Run npm run build first.");

const attrs = (node) => Object.fromEntries(node.attrs.map(({ name, value }) => [name, value]));
let pictures = 0;
let pages = 0;
function inspect(node, page) {
  if (node.tagName === "picture" && !("data-lightbox-picture" in attrs(node))) {
    const elements = node.childNodes.filter((child) => child.tagName);
    const image = attrs(elements.at(-1));
    if (!image.src?.startsWith("/_astro/")) return;
    pictures++;
    assert.deepEqual(
      elements.map((child) => child.tagName),
      ["source", "source", "img"],
      page,
    );
    assert("alt" in image && image.sizes && files.has(image.src), page);
    let expected;
    for (const [index, element] of elements.entries()) {
      const { srcset, sizes, type } = attrs(element);
      const format = ["jxl", "avif", "webp"][index];
      if (index < 2) assert.equal(type, "image/" + format, page);
      assert.equal(sizes, image.sizes, page);
      const widths = srcset.split(",").map((part) => {
        const [url, descriptor] = part.trim().split(/\s+/);
        const file = files.get(url);
        assert(file, `Missing ${url} in ${page}`);
        assert.equal(file.format, format, url);
        assert.equal(descriptor, `${file.width}w`, url);
        return file.width;
      });
      expected ??= [...new Set(widths)].sort((a, b) => a - b);
      assert.deepEqual(widths, expected, page);
    }
  }
  if (node.tagName === "meta" && attrs(node).property === "og:image") {
    const path = new URL(attrs(node).content).pathname;
    if (path.startsWith("/_astro/")) {
      const file = files.get(path);
      assert(file && file.format === "jpg" && file.width === 1200 && file.height === 630, path);
    }
  }
  for (const child of node.childNodes ?? []) inspect(child, page);
}
for (const name of await readdir("dist", { recursive: true })) {
  if (!name.endsWith(".html")) continue;
  pages++;
  inspect(parse(await readFile("dist/" + name, "utf8")), name);
}
assert(pictures && pages);
console.log(
  `Verified ${files.size} files and ${pictures} responsive pictures across ${pages} pages.`,
);
