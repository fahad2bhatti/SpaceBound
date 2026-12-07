// cinema-v1: branded screenshot composer + share helpers.
// Pure canvas work, no three.js: takes a raw WebGL frame and turns it into a
// shareable "postcard" (grade, vignette, grain, letterbox, title block).

export type LookId = "cinema" | "noir" | "nova" | "raw";

export type Look = {
  id: LookId;
  label: string;
  /** CSS filter used for the live preview on the <canvas>. */
  css: string;
  /** Same grade, applied with ctx.filter while compositing. */
  grade: string;
};

export const LOOKS: Look[] = [
  { id: "cinema", label: "Cinema", css: "contrast(1.12) saturate(1.16) sepia(0.05)", grade: "contrast(1.12) saturate(1.16) sepia(0.05)" },
  { id: "nova", label: "Nova", css: "contrast(1.1) saturate(1.55) hue-rotate(-10deg)", grade: "contrast(1.1) saturate(1.55) hue-rotate(-10deg)" },
  { id: "noir", label: "Noir", css: "grayscale(1) contrast(1.28) brightness(0.98)", grade: "grayscale(1) contrast(1.28) brightness(0.98)" },
  { id: "raw", label: "Raw", css: "none", grade: "none" },
];

export function lookById(id: LookId): Look {
  return LOOKS.find((l) => l.id === id) ?? LOOKS[0];
}

export type PostcardOpts = {
  /** data URL from the WebGL canvas. */
  image: string;
  ship: string;
  place: string;
  credits: number;
  look: LookId;
  letterbox: boolean;
};

const W = 1600;
const H = 900;

function spaced(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number): void {
  let cx = x;
  for (const ch of text) {
    ctx.fillText(ch, cx, y);
    cx += ctx.measureText(ch).width + gap;
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("frame decode failed"));
    img.src = src;
  });
}

/** Draw a source image covering the whole postcard, preserving aspect. */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement): void {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const scale = Math.max(W / iw, H / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

function grain(ctx: CanvasRenderingContext2D, amount: number): void {
  const g = document.createElement("canvas");
  g.width = 220;
  g.height = 124;
  const gx = g.getContext("2d");
  if (!gx) return;
  const data = gx.createImageData(g.width, g.height);
  for (let i = 0; i < data.data.length; i += 4) {
    const v = 90 + Math.random() * 130;
    data.data[i] = v;
    data.data[i + 1] = v;
    data.data[i + 2] = v;
    data.data[i + 3] = 255;
  }
  gx.putImageData(data, 0, 0);
  ctx.save();
  ctx.globalAlpha = amount;
  ctx.globalCompositeOperation = "overlay";
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(g, 0, 0, W, H);
  ctx.restore();
}

function vignette(ctx: CanvasRenderingContext2D): void {
  const r = ctx.createRadialGradient(W / 2, H * 0.48, H * 0.18, W / 2, H * 0.5, H * 0.78);
  r.addColorStop(0, "rgba(0,0,0,0)");
  r.addColorStop(0.65, "rgba(0,0,0,0.16)");
  r.addColorStop(1, "rgba(0,0,0,0.55)");
  ctx.fillStyle = r;
  ctx.fillRect(0, 0, W, H);
}

/** Build the finished postcard and return it as a JPEG data URL. */
export async function buildPostcard(o: PostcardOpts): Promise<string> {
  const img = await loadImage(o.image);
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas unavailable");

  const look = lookById(o.look);
  ctx.save();
  try {
    ctx.filter = look.grade;
  } catch {
    /* older WebView: skip the grade rather than fail the shot */
  }
  cover(ctx, img);
  ctx.restore();

  vignette(ctx);
  grain(ctx, 0.09);

  // Bottom scrim so the title block always reads, even over a bright planet.
  const scrim = ctx.createLinearGradient(0, H * 0.62, 0, H);
  scrim.addColorStop(0, "rgba(4,6,10,0)");
  scrim.addColorStop(1, "rgba(4,6,10,0.82)");
  ctx.fillStyle = scrim;
  ctx.fillRect(0, H * 0.62, W, H * 0.38);

  if (o.letterbox) {
    const bar = Math.round(H * 0.062);
    ctx.fillStyle = "#04060a";
    ctx.fillRect(0, 0, W, bar);
    ctx.fillRect(0, H - bar, W, bar);
  }

  // Title block, sitting inside the bottom letterbox bar.
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#e7eef6";
  ctx.font = '600 60px "Barlow Condensed", "Arial Narrow", sans-serif';
  spaced(ctx, "SPACEBOUND", 64, H - 62, 2);
  ctx.fillStyle = "#e8893a";
  ctx.font = '500 22px "Outfit", system-ui, sans-serif';
  spaced(ctx, "BEYOND EARTH", 66, H - 32, 5);

  // Right side: where and what.
  ctx.textAlign = "right";
  ctx.fillStyle = "#e7eef6";
  ctx.font = '600 34px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(o.place.toUpperCase(), W - 64, H - 62);
  ctx.fillStyle = "#8ecfff";
  ctx.font = '500 21px "Outfit", system-ui, sans-serif';
  ctx.fillText(o.ship.toUpperCase(), W - 64, H - 32);

  // Accent rule between the frame and the caption.
  ctx.strokeStyle = "rgba(232,137,58,0.8)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(64, H - 130);
  ctx.lineTo(W - 64, H - 130);
  ctx.stroke();

  // Small stamp, top-left inside the frame.
  ctx.textAlign = "left";
  ctx.fillStyle = "rgba(231,238,246,0.6)";
  ctx.font = '500 19px "Outfit", system-ui, sans-serif';
  ctx.fillText(`${o.credits.toLocaleString("en-US")} CR`, 66, 46);

  return canvas.toDataURL("image/jpeg", 0.92);
}

export function downloadPostcard(dataUrl: string, name = "spacebound-postcard.jpg"): void {
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/** Web Share (files) when the platform supports it. Returns false to let the UI fall back. */
export async function sharePostcard(dataUrl: string, text: string): Promise<boolean> {
  try {
    const blob = await (await fetch(dataUrl)).blob();
    const file = new File([blob], "spacebound.jpg", { type: blob.type || "image/jpeg" });
    const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], text });
      return true;
    }
  } catch {
    /* user cancelled or unsupported */
  }
  return false;
}
