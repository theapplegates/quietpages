import { hash } from "node:crypto";
import { mkdir, readFile, readdir, rename, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { imageMetadata } from "astro/assets/utils";

const root = new URL("../", import.meta.url);
const photo = /\.(jpe?g|png|avif|webp|tiff?)$/i;
const variant = /\.(jpe?g|png|avif|webp|jxl)$/i;

async function measure(bytes, name) {
  const { width, height, format } = await imageMetadata(bytes, name);
  return { width, height, format: format === "jxl-stream" ? "jxl" : format, bytes: bytes.length };
}

/** @returns {import("astro").AstroIntegration} */
export function imageManifest() {
  const originals = new Map();
  return {
    name: "jimp-images",
    hooks: {
      "astro:build:setup"({ updateConfig }) {
        updateConfig({
          plugins: [
            {
              name: "jimp-originals",
              generateBundle(_, bundle) {
                // Vite names the originals before Astro replaces them with variants.
                for (const file of Object.values(bundle)) {
                  if (file.type !== "asset" || !photo.test(file.fileName)) continue;
                  const stem = basename(file.fileName, extname(file.fileName));
                  originals.set(hash("sha256", file.source), stem);
                }
              },
            },
          ],
        });
      },
      async "astro:build:done"({ dir, logger }) {
        const assets = fileURLToPath(new URL("_astro/", dir));
        const names = (await readdir(assets)).filter((name) => variant.test(name)).sort();
        const sources = fileURLToPath(new URL("src/", root));
        const manifest = {};
        const measured = new Map();
        for (const name of (await readdir(sources, { recursive: true })).sort()) {
          if (!photo.test(name)) continue;
          const path = "src/" + name.replaceAll("\\", "/");
          const bytes = await readFile(join(sources, name));
          const stem = originals.get(hash("sha256", bytes));
          if (!stem) continue;
          const files = names.filter((file) => file.startsWith(stem + "_"));
          if (!files.length) continue;
          const variants = [];
          for (const file of files) {
            if (!measured.has(file)) {
              measured.set(file, await measure(await readFile(join(assets, file)), file));
            }
            variants.push({ path: "/_astro/" + file, ...measured.get(file) });
          }
          variants.sort((a, b) => a.width - b.width || a.format.localeCompare(b.format));
          manifest[path] = { ...(await measure(bytes, path)), variants };
        }
        if (names.length && !measured.size) throw new Error("No Jimp output matched its original.");
        const data = new URL("src/data/", root);
        await mkdir(data, { recursive: true });
        const temporary = new URL(`jimp-generated.${process.pid}.tmp`, data);
        await writeFile(temporary, JSON.stringify(manifest, null, 2) + "\n");
        await rename(temporary, new URL("jimp-generated.json", data));
        const total = [...measured.values()].reduce((sum, item) => sum + item.bytes, 0);
        logger.info(
          `${measured.size} images (${total.toLocaleString("en-US")} bytes) recorded in src/data/jimp-generated.json`,
        );
      },
    },
  };
}
