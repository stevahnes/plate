/**
 * Longest-edge cap (in px) for uploaded photos, tunable without a code change
 * via `NEXT_PUBLIC_IMAGE_MAX_EDGE`. Bigger keeps nutrition labels/fine print
 * legible for the vision model but costs more input tokens; smaller is cheaper.
 * Falls back to 1600 when the env var is unset or not a valid positive number.
 */
const DEFAULT_MAX_EDGE = (() => {
  const n = Number(process.env.NEXT_PUBLIC_IMAGE_MAX_EDGE);
  return Number.isFinite(n) && n > 0 ? n : 1600;
})();

/**
 * Reads an image File, downscales it on a canvas, and returns a JPEG data URL.
 *
 * The longest edge is kept high enough that printed text — nutrition labels,
 * ingredient lists, brand names — stays legible for the vision model, which is
 * essential for accurate estimates of packaged products. This is deliberately
 * larger than a "looks fine to a human" thumbnail at the cost of a bigger
 * upload payload and more input tokens.
 */
export async function fileToResizedDataUrl(
  file: File,
  maxEdge = DEFAULT_MAX_EDGE,
  quality = 0.88
): Promise<string> {
  const dataUrl = await readAsDataUrl(file);
  const img = await loadImage(dataUrl);

  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const width = Math.round(img.width * scale);
  const height = Math.round(img.height * scale);

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return dataUrl;

  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL("image/jpeg", quality);
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}
