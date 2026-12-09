/* A small flattened copy of the painting in progress, so the Art Room can hang
   the visitor's own latest work on its easel. It is written next to the
   autosave, stays on this device (localStorage, same origin) and is never
   sent anywhere. A blank canvas clears it, so the easel keeps its own
   painting until there is something to show. */

export const EASEL_KEY = "plumbmonkey.easel.v1";
const MAX_SIDE = 768;
const PAPER = "#f4efe6";

const isBlank = (context: CanvasRenderingContext2D, width: number, height: number) => {
  const { data } = context.getImageData(0, 0, width, height);
  const step = Math.max(1, Math.floor((width * height) / 4096)) * 4;
  const [r, g, b] = [data[0], data[1], data[2]];
  for (let i = 0; i < data.length; i += step) {
    if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) > 18) return false;
  }
  return true;
};

export function saveEaselThumbnail(source: HTMLCanvasElement, name: string) {
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
    const width = Math.max(1, Math.round(source.width * scale));
    const height = Math.max(1, Math.round(source.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) return;
    context.fillStyle = PAPER;
    context.fillRect(0, 0, width, height);
    context.drawImage(source, 0, 0, width, height);
    if (isBlank(context, width, height)) { localStorage.removeItem(EASEL_KEY); return; }
    localStorage.setItem(EASEL_KEY, JSON.stringify({
      v: 1, at: Date.now(), name: String(name || "").slice(0, 80), width, height,
      url: canvas.toDataURL("image/jpeg", 0.82),
    }));
  } catch { /* optional: storage full or canvas unavailable */ }
}
