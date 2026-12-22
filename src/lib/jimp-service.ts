import type { LocalImageService } from "astro";
import { baseService } from "astro/assets";
import { createJimp } from "@jimp/core";
import avif from "@jimp/wasm-avif";
import jxl from "@jimp/wasm-jxl";
import webp from "@jimp/wasm-webp";
import { defaultFormats, defaultPlugins, ResizeStrategy } from "jimp";
import { articleWidths, readingSizes } from "./images";

const Jimp = createJimp({
  formats: [...defaultFormats, jxl, avif, webp],
  plugins: defaultPlugins,
});

const qualityDefaults: Record<string, number> = { jxl: 84, avif: 60, webp: 82, jpg: 86, jpeg: 86 };
const mode = ResizeStrategy.LANCZOS2;

// Astro reuses each source buffer across widths and formats during a build.
// Clone before resizing so every rendition starts from the original pixels.
const originals = new WeakMap<Uint8Array, ReturnType<typeof Jimp.fromBuffer>>();

const service: LocalImageService = {
  ...baseService,
  async validateOptions(options, config, logger) {
    // Plain .md posts use Astro's built-in image renderer, without a component.
    if (
      !options.widths &&
      !options.densities &&
      !options.format &&
      typeof options.src !== "string" &&
      options.src.format !== "svg" &&
      options.width === options.src.width
    ) {
      options.widths = [...articleWidths];
      options.sizes = readingSizes;
      if (options.width > 1920) {
        options.height = Math.round((1920 * options.src.height) / options.width);
        options.width = 1920;
      }
    }
    const validated = await baseService.validateOptions!(options, config, logger);
    // Include the encoder quality in Astro's cache key and development URLs.
    validated.quality ??= qualityDefaults[validated.format ?? "webp"];
    return validated;
  },
  async transform(input, options) {
    const { width, height, fit, format = "webp" } = options;
    if (format === "svg") return { data: input, format };

    let original = originals.get(input);
    if (!original) {
      original = Jimp.fromBuffer(input, { "image/jpeg": { maxMemoryUsageInMB: 1024 } });
      originals.set(input, original);
    }
    const image = (await original).clone();
    if (fit === "cover" && width && height) {
      image.crop(image.coverRect({ w: width, h: height }));
    }
    const w = Math.min(width || image.width, image.width);
    const h = Math.min(height || image.height, image.height);
    if (w !== image.width || h !== image.height) image.resize({ w, h, mode });

    const quality = Math.min(100, Math.max(1, Number(options.quality) || qualityDefaults[format]));
    switch (format) {
      case "jxl":
        return { data: await image.getBuffer("image/jxl", { quality, effort: 4 }), format };
      case "avif":
        return { data: await image.getBuffer("image/avif", { quality, speed: 9 }), format };
      case "webp":
        return { data: await image.getBuffer("image/webp", { quality }), format };
      case "jpg":
      case "jpeg":
        return { data: await image.getBuffer("image/jpeg", { quality }), format };
      case "png":
        return { data: await image.getBuffer("image/png"), format };
      default:
        throw new Error(`Unsupported image format: ${format}`);
    }
  },
};

export default service;
