import assert from "node:assert/strict";
import test from "node:test";
import { splitPostImages } from "../src/lib/post-images.ts";

test("image keys keep alt text, priority and surrounding article markup", () => {
  const [before, first, between, second, after] = splitPostImages(
    '<p><img src="jimp:river-bank" alt="Sky &amp; water"></p>' +
      '<jimp-picture src="sky" alt="" loading="eager" fetchpriority="high"></jimp-picture>.',
  );
  assert.equal(before + between + after, "<p></p>.");
  assert.equal(first.key, "river-bank");
  assert.equal(first.alt, "Sky & water");
  assert.equal(first.loading, "lazy");
  assert.equal(second.alt, "");
  assert.equal(second.loading, "eager");
  assert.equal(second.fetchpriority, "high");
});

test("examples, comments and ordinary pictures stay intact", () => {
  const html =
    '<code>![Example](jimp:photo)</code><!-- <img src="jimp:no"> --><img src="/photo.jpg">';
  assert.deepEqual(splitPostImages(html), [html]);
});

test("invalid photo paths and missing alt text fail the build", () => {
  assert.throws(() => splitPostImages('<img alt="x" src="jimp:../bad">'));
  assert.throws(() => splitPostImages('<jimp-picture src="no-alt"></jimp-picture>'));
});
