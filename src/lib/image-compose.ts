export type LogoPosition =
    | "top-left"
    | "top-center"
    | "top-right"
    | "middle-left"
    | "center"
    | "middle-right"
    | "bottom-left"
    | "bottom-center"
    | "bottom-right";

export const LOGO_POSITIONS: LogoPosition[] = [
    "top-left",
    "top-center",
    "top-right",
    "middle-left",
    "center",
    "middle-right",
    "bottom-left",
    "bottom-center",
    "bottom-right",
];

/** Logo width as a share of the image width. */
export const LOGO_SIZES = { sm: 0.12, md: 0.18, lg: 0.26 } as const;
export type LogoSize = keyof typeof LOGO_SIZES;

function loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("Couldn't load the image"));
        img.src = src;
    });
}

/**
 * Draws the logo onto the image at the chosen spot and returns a JPEG.
 * The logo keeps its own proportions and transparency; a small margin keeps it off the edges.
 */
export async function composeLogo(
    baseUrl: string,
    logoUrl: string,
    position: LogoPosition,
    size: LogoSize
): Promise<Blob> {
    const [base, logo] = await Promise.all([loadImage(baseUrl), loadImage(logoUrl)]);
    const W = base.naturalWidth;
    const H = base.naturalHeight;
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser can't draw images");
    ctx.drawImage(base, 0, 0, W, H);

    // SVGs without a size report 0; treat them as square.
    const lw0 = logo.naturalWidth || 300;
    const lh0 = logo.naturalHeight || lw0;
    let lw = W * LOGO_SIZES[size];
    let lh = (lw * lh0) / lw0;
    // Very tall logos: cap the height too.
    const maxH = H * LOGO_SIZES[size] * 1.4;
    if (lh > maxH) {
        lw = (lw * maxH) / lh;
        lh = maxH;
    }
    const margin = Math.round(Math.min(W, H) * 0.04);
    const [v, h] = position === "center" ? ["middle", "center"] : position.split("-");
    const x = h === "left" ? margin : h === "right" ? W - lw - margin : (W - lw) / 2;
    const y = v === "top" ? margin : v === "bottom" ? H - lh - margin : (H - lh) / 2;
    // Keep the logo readable: if it is too close in brightness to what is behind it,
    // put a soft rounded backing (light behind a dark logo, dark behind a light one).
    const logoLum = averageLuminance(logo, 0, 0, lw0, lh0, true);
    const bgLum = averageLuminance(base, x, y, lw, lh, false);
    if (logoLum !== null && bgLum !== null && Math.abs(logoLum - bgLum) < 0.35) {
        const pad = Math.round(Math.max(lw, lh) * 0.12);
        ctx.save();
        ctx.fillStyle = logoLum < 0.5 ? "rgba(255,255,255,0.88)" : "rgba(17,24,39,0.62)";
        roundRect(ctx, x - pad, y - pad, lw + pad * 2, lh + pad * 2, pad);
        ctx.fill();
        ctx.restore();
    }
    ctx.drawImage(logo, x, y, lw, lh);

    return new Promise((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Couldn't create the image"))), "image/jpeg", 0.88)
    );
}

/** Average brightness (0 dark … 1 light) of an image area; only opaque pixels when `opaqueOnly`. */
function averageLuminance(
    img: HTMLImageElement,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    opaqueOnly: boolean
): number | null {
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 48;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    if (opaqueOnly) ctx.drawImage(img, 0, 0, 48, 48);
    else ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 48, 48);
    const { data } = ctx.getImageData(0, 0, 48, 48);
    let sum = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
        if (opaqueOnly && data[i + 3] < 128) continue;
        sum += (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255;
        n++;
    }
    return n ? sum / n : null;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
}

/**
 * The logo's main colours as hex, most used first (up to 4). Transparent,
 * near-white and near-black pixels are left out unless that is all there is.
 */
export async function extractPalette(logoUrl: string): Promise<string[]> {
    const img = await loadImage(logoUrl);
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, 64, 64);
    const { data } = ctx.getImageData(0, 0, 64, 64);

    const count = (skipNeutral: boolean) => {
        const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
        for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 160) continue;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            if (skipNeutral && ((r > 235 && g > 235 && b > 235) || (r < 20 && g < 20 && b < 20))) continue;
            const key = `${r >> 4},${g >> 4},${b >> 4}`;
            const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
            e.n++;
            e.r += r;
            e.g += g;
            e.b += b;
            buckets.set(key, e);
        }
        return [...buckets.values()].sort((a, b) => b.n - a.n);
    };
    let ranked = count(true);
    if (!ranked.length) ranked = count(false);

    const picked: Array<[number, number, number]> = [];
    for (const e of ranked) {
        const rgb: [number, number, number] = [e.r / e.n, e.g / e.n, e.b / e.n];
        const distinct = picked.every((p) => Math.hypot(p[0] - rgb[0], p[1] - rgb[1], p[2] - rgb[2]) > 60);
        if (distinct) picked.push(rgb);
        if (picked.length === 4) break;
    }
    return picked.map(([r, g, b]) => "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""));
}
