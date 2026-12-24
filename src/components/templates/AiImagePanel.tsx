"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import axios from "axios";
import { backend } from "@/lib/axios";
import { ImagePlus, Loader2, Maximize2, Sparkles, Stamp, Upload, Wand2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { apiErrorMessage } from "@/contexts/AuthContext";
import { uploadFile, type UploadedFile } from "@/lib/files";
import { composeLogo, extractPalette, LOGO_POSITIONS, LOGO_SIZES, type LogoPosition, type LogoSize } from "@/lib/image-compose";
import { cn } from "@/lib/utils";

type Mode = "generate" | "edit";

const SIZES = [
    { value: "auto", label: "Auto" },
    { value: "1536x1024", label: "Landscape (banner)" },
    { value: "1024x1024", label: "Square" },
    { value: "1024x1536", label: "Portrait" },
];

const EDITABLE = ["image/png", "image/jpeg", "image/webp"];
const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const POSITION_LABELS: Record<LogoPosition, string> = {
    "top-left": "Top left",
    "top-center": "Top centre",
    "top-right": "Top right",
    "middle-left": "Middle left",
    center: "Centre",
    "middle-right": "Middle right",
    "bottom-left": "Bottom left",
    "bottom-center": "Bottom centre",
    "bottom-right": "Bottom right",
};

/**
 * Places the logo over the live preview with the same spot and size rules as
 * composeLogo, so what the user sees is close to the final image.
 */
function logoOverlayStyle(position: LogoPosition, size: LogoSize): CSSProperties {
    const [v, h] = position === "center" ? ["middle", "center"] : position.split("-");
    const share = LOGO_SIZES[size];
    return {
        width: `${share * 100}%`,
        maxHeight: `${share * 1.4 * 100}%`,
        left: h === "left" ? "4%" : h === "center" ? "50%" : undefined,
        right: h === "right" ? "4%" : undefined,
        top: v === "top" ? "4%" : v === "middle" ? "50%" : undefined,
        bottom: v === "bottom" ? "4%" : undefined,
        transform: `translate(${h === "center" ? "-50%" : "0"}, ${v === "middle" ? "-50%" : "0"})`,
    };
}

interface AiImagePanelProps {
    /** Called with the stored image once the user chooses to use it. */
    onInsert: (image: UploadedFile) => void;
}

/**
 * Optional image for a template. Off by default — OpenAI is only called when the
 * user turns this on and clicks Generate. Two ways: a new image from a prompt,
 * or the user's own image edited with a prompt.
 */
export function AiImagePanel({ onInsert }: AiImagePanelProps) {
    const [enabled, setEnabled] = useState(false);
    const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
    const [mode, setMode] = useState<Mode>("generate");
    const [prompt, setPrompt] = useState("");
    const [size, setSize] = useState("auto");
    const [source, setSource] = useState<File | null>(null);
    const [sourcePreview, setSourcePreview] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [result, setResult] = useState<UploadedFile | null>(null);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [insertedKey, setInsertedKey] = useState<string | null>(null);
    const [inserting, setInserting] = useState(false);
    const fileRef = useRef<HTMLInputElement>(null);

    // Optional logo, placed on the generated image in the browser (exact, no extra OpenAI call).
    const [logo, setLogo] = useState<{ file: File; url: string } | null>(null);
    const [logoPos, setLogoPos] = useState<LogoPosition>("bottom-right");
    const [logoSize, setLogoSize] = useState<LogoSize>("md");
    const [composed, setComposed] = useState<{ key: string; url: string; blob: Blob } | null>(null);
    const logoRef = useRef<HTMLInputElement>(null);
    const [matchLogo, setMatchLogo] = useState(true);
    const [paletteFor, setPaletteFor] = useState<{ url: string; colors: string[] } | null>(null);
    const palette = logo && paletteFor?.url === logo.url ? paletteFor.colors : [];

    // Read the logo's main colours once per logo.
    useEffect(() => {
        if (!logo) return;
        let cancelled = false;
        extractPalette(logo.url)
            .then((colors) => {
                if (!cancelled) setPaletteFor({ url: logo.url, colors });
            })
            .catch(() => {
                if (!cancelled) setPaletteFor({ url: logo.url, colors: [] });
            });
        return () => {
            cancelled = true;
        };
    }, [logo]);

    /**
     * The prompt sent to OpenAI. With a logo and "match" on, it adds the logo's
     * colours as the brand palette and asks for a clear spot where the logo goes.
     */
    const buildPrompt = () => {
        const base = prompt.trim();
        if (!logo || !matchLogo) return base;
        const where = POSITION_LABELS[logoPos].toLowerCase();
        const colours = palette.length ? ` Use a colour palette based on these brand colours: ${palette.join(", ")}.` : "";
        const guide =
            `\n\nBrand style:${colours} Match the look and mood of a brand with this palette.` +
            ` Keep the ${where} area of the image calm, plain and uncluttered so a logo can be placed there;` +
            ` do not draw any logo, watermark or text in that area.`;
        return (base.slice(0, 4000 - guide.length) + guide).trim();
    };

    // What is shown and inserted: the generated image, plus the logo when one is set.
    const currentKey = result ? (logo ? `${result.id}|${logo.url}|${logoPos}|${logoSize}` : result.id) : null;
    const composedReady = !!logo && composed?.key === currentKey;
    const shownUrl = result ? (logo ? (composedReady ? composed!.url : null) : result.url) : null;

    useEffect(() => {
        if (!result || !logo) return;
        const key = `${result.id}|${logo.url}|${logoPos}|${logoSize}`;
        let cancelled = false;
        composeLogo(result.url, logo.url, logoPos, logoSize)
            .then((blob) => {
                if (cancelled) return;
                const url = URL.createObjectURL(blob);
                setComposed((prev) => {
                    if (prev) URL.revokeObjectURL(prev.url);
                    return { key, url, blob };
                });
            })
            .catch((err) => {
                if (!cancelled) setError(err instanceof Error ? err.message : String(err));
            });
        return () => {
            cancelled = true;
        };
    }, [result, logo, logoPos, logoSize]);

    const chooseLogo = (file: File | undefined) => {
        if (!file) return;
        if (!LOGO_TYPES.includes(file.type)) {
            setError("Choose a PNG, JPEG, WebP or SVG logo.");
            return;
        }
        if (file.size > 5 * 1024 * 1024) {
            setError("The logo must be under 5 MB.");
            return;
        }
        setError(null);
        setLogo((prev) => {
            if (prev) URL.revokeObjectURL(prev.url);
            return { file, url: URL.createObjectURL(file) };
        });
    };
    const removeLogo = () => {
        setLogo((prev) => {
            if (prev) URL.revokeObjectURL(prev.url);
            return null;
        });
    };

    const insert = async () => {
        if (!result || !currentKey) return;
        if (!logo) {
            onInsert(result);
            setInsertedKey(currentKey);
            return;
        }
        if (!composedReady) return;
        setInserting(true);
        try {
            const name = result.filename.replace(/\.[a-z0-9]+$/i, "") + "-logo.jpg";
            const uploaded = await uploadFile(composed!.blob, name);
            onInsert(uploaded);
            setInsertedKey(currentKey);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
        } finally {
            setInserting(false);
        }
    };

    // Only ask the server once the user opts in.
    useEffect(() => {
        if (!enabled || aiAvailable !== null) return;
        let cancelled = false;
        backend
            .get<{ enabled: boolean }>("/api/ai/images/status")
            .then((res) => { if (!cancelled) setAiAvailable(!!res.data.enabled); })
            .catch(() => { if (!cancelled) setAiAvailable(false); });
        return () => { cancelled = true; };
    }, [enabled, aiAvailable]);

    const setSourceFile = (file: File | null) => {
        setSourcePreview((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return file ? URL.createObjectURL(file) : null;
        });
        setSource(file);
    };

    const chooseSource = (file: File | undefined) => {
        setError(null);
        if (!file) return;
        if (!EDITABLE.includes(file.type)) {
            setError("Choose a PNG, JPEG or WebP image.");
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            setError("The image must be under 10 MB.");
            return;
        }
        setSourceFile(file);
    };

    const canGenerate =
        aiAvailable === true && !busy && prompt.trim().length >= 3 && (mode === "generate" || !!source);

    const handleGenerate = async () => {
        if (!canGenerate) return;
        setBusy(true);
        setError(null);
        setResult(null);
        try {
            if (mode === "generate") {
                const res = await backend.post<UploadedFile>("/api/ai/images/generate", {
                    prompt: buildPrompt(),
                    size,
                });
                setResult(res.data);
            } else {
                const form = new FormData();
                form.append("image", source!, source!.name);
                form.append("prompt", buildPrompt());
                form.append("size", size);
                const res = await backend.post<UploadedFile>("/api/ai/images/edit", form);
                setResult(res.data);
            }
        } catch (err) {
            if (axios.isAxiosError(err)) {
                setError(apiErrorMessage(err.response?.data, `Image generation failed (${err.response?.status ?? err.message})`));
            } else {
                setError(err instanceof Error ? err.message : String(err));
            }
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="rounded-lg border border-border bg-muted/20">
            <div className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                    <ImagePlus className="w-4 h-4 text-primary shrink-0" />
                    <Label htmlFor="ai-image-toggle" className="text-xs font-semibold cursor-pointer">
                        Add an image
                    </Label>
                    <span className="text-[11px] text-muted-foreground truncate hidden sm:inline">
                        · generate one with AI, or edit your own
                    </span>
                </div>
                <Switch id="ai-image-toggle" checked={enabled} onCheckedChange={setEnabled} />
            </div>

            {enabled && (
                <div className="border-t border-border px-3 py-3 space-y-3">
                    {aiAvailable === false && (
                        <p className="text-xs text-amber-700 dark:text-amber-400">
                            AI images aren&apos;t set up yet. Add <code className="font-mono">OPENAI_API_KEY</code> to the API&apos;s .env and restart it.
                        </p>
                    )}

                    <div className="flex items-center gap-1 p-0.5 rounded-md bg-muted w-fit">
                        {(["generate", "edit"] as Mode[]).map((m) => (
                            <button
                                key={m}
                                type="button"
                                onClick={() => { setMode(m); setError(null); }}
                                className={cn(
                                    "px-3 py-1 text-xs rounded font-medium transition-colors flex items-center gap-1.5",
                                    mode === m ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"
                                )}
                            >
                                {m === "generate" ? <Sparkles className="w-3 h-3" /> : <Wand2 className="w-3 h-3" />}
                                {m === "generate" ? "New from text" : "Edit my image"}
                            </button>
                        ))}
                    </div>

                    <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                        <div className="space-y-2">
                            {mode === "edit" && (
                                <div className="flex items-center gap-2">
                                    {sourcePreview && source ? (
                                        <div className="relative">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={sourcePreview} alt={source.name} className="h-14 w-14 object-cover rounded border" />
                                            <button
                                                type="button"
                                                onClick={() => setSourceFile(null)}
                                                className="absolute -top-1.5 -right-1.5 bg-background border rounded-full p-0.5"
                                                aria-label="Remove image"
                                            >
                                                <X className="w-3 h-3" />
                                            </button>
                                        </div>
                                    ) : null}
                                    <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => fileRef.current?.click()}>
                                        <Upload className="w-3.5 h-3.5" />
                                        {source ? "Change image" : "Choose image"}
                                    </Button>
                                    <input
                                        ref={fileRef}
                                        type="file"
                                        accept={EDITABLE.join(",")}
                                        className="hidden"
                                        onChange={(e) => { chooseSource(e.target.files?.[0]); e.target.value = ""; }}
                                    />
                                </div>
                            )}
                            <Textarea
                                value={prompt}
                                onChange={(e) => setPrompt(e.target.value)}
                                rows={2}
                                maxLength={4000}
                                placeholder={
                                    mode === "generate"
                                        ? "Describe the image, e.g. “A clean blue banner welcoming new contractors, office skyline”"
                                        : "What should change? e.g. “Put this logo on a soft gradient background”"
                                }
                                className="text-sm resize-none"
                            />
                            <div className="flex items-center gap-2">
                                <Select value={size} onValueChange={setSize}>
                                    <SelectTrigger className="h-8 w-[170px] text-xs">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {SIZES.map((s) => (
                                            <SelectItem key={s.value} value={s.value} className="text-xs">{s.label}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                                <Button type="button" size="sm" className="h-8 gap-1.5" disabled={!canGenerate} onClick={handleGenerate}>
                                    {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                                    {busy ? "Generating…" : result ? "Generate again" : "Generate"}
                                </Button>
                                {busy && <span className="text-[11px] text-muted-foreground">This can take up to a minute.</span>}
                            </div>
                            {error && <p className="text-xs text-destructive">{error}</p>}

                            {/* Logo: added on top of the generated image */}
                            <div className="rounded-md border border-border bg-background/60 p-2.5 space-y-2">
                                <div className="flex items-center gap-2">
                                    <Stamp className="w-3.5 h-3.5 text-muted-foreground" />
                                    <span className="text-xs font-semibold">Logo</span>
                                    <span className="text-[11px] text-muted-foreground">· optional, placed on the image</span>
                                </div>
                                {!logo ? (
                                    <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5" onClick={() => logoRef.current?.click()}>
                                        <Upload className="w-3.5 h-3.5" />
                                        Add logo
                                    </Button>
                                ) : (
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <div className="space-y-3">
                                        <div className="flex items-center gap-2">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={logo.url} alt="Logo" className="h-10 w-10 object-contain rounded border bg-[repeating-conic-gradient(#f3f4f6_0%_25%,#fff_0%_50%)] bg-[length:10px_10px]" />
                                            <div className="min-w-0">
                                                <p className="text-xs font-medium truncate max-w-[140px]" title={logo.file.name}>{logo.file.name}</p>
                                                <div className="flex gap-2 text-[11px]">
                                                    <button type="button" className="text-primary hover:underline" onClick={() => logoRef.current?.click()}>Change</button>
                                                    <button type="button" className="text-destructive hover:underline" onClick={removeLogo}>Remove</button>
                                                </div>
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-muted-foreground mb-1">Position</p>
                                            <div role="radiogroup" aria-label="Logo position" className="grid grid-cols-3 gap-1 w-[78px]">
                                                {LOGO_POSITIONS.map((p) => (
                                                    <button
                                                        key={p}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={logoPos === p}
                                                        aria-label={POSITION_LABELS[p]}
                                                        title={POSITION_LABELS[p]}
                                                        onClick={() => setLogoPos(p)}
                                                        className={cn(
                                                            "h-6 w-6 rounded border flex items-center justify-center",
                                                            logoPos === p ? "border-primary bg-primary" : "border-border bg-muted/40 hover:border-primary/50"
                                                        )}
                                                    >
                                                        <span className={cn("h-1.5 w-1.5 rounded-full", logoPos === p ? "bg-primary-foreground" : "bg-muted-foreground/40")} />
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-muted-foreground mb-1">Size</p>
                                            <div role="radiogroup" aria-label="Logo size" className="inline-flex rounded-md bg-muted p-0.5">
                                                {(["sm", "md", "lg"] as LogoSize[]).map((sz) => (
                                                    <button
                                                        key={sz}
                                                        type="button"
                                                        role="radio"
                                                        aria-checked={logoSize === sz}
                                                        onClick={() => setLogoSize(sz)}
                                                        className={cn(
                                                            "px-2.5 py-1 text-[11px] rounded font-medium",
                                                            logoSize === sz ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground"
                                                        )}
                                                    >
                                                        {sz === "sm" ? "Small" : sz === "md" ? "Medium" : "Large"}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>
                                        </div>
                                        <div>
                                            <p className="text-[11px] text-muted-foreground mb-1">Live preview</p>
                                            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md border bg-muted">
                                                {result ? (
                                                    // eslint-disable-next-line @next/next/no-img-element
                                                    <img src={result.url} alt="" aria-hidden className="absolute inset-0 h-full w-full object-cover" />
                                                ) : (
                                                    <span className="absolute inset-0 flex items-center justify-center px-3 text-center text-[11px] text-muted-foreground">
                                                        Your generated image appears here
                                                    </span>
                                                )}
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img src={logo.url} alt="" aria-hidden className="absolute object-contain pointer-events-none" style={logoOverlayStyle(logoPos, logoSize)} />
                                            </div>
                                        </div>
                                    </div>
                                )}
                                {logo && (
                                    <div className="space-y-1.5 pt-1">
                                        <label className="flex items-center gap-2 text-xs cursor-pointer">
                                            <input
                                                type="checkbox"
                                                checked={matchLogo}
                                                onChange={(e) => setMatchLogo(e.target.checked)}
                                                className="h-3.5 w-3.5 accent-primary"
                                            />
                                            Match the image to my logo
                                            {palette.length > 0 && (
                                                <span className="flex items-center gap-1" aria-label={`Logo colours: ${palette.join(", ")}`}>
                                                    {palette.map((c) => (
                                                        <span key={c} title={c} className="h-3.5 w-3.5 rounded-full border border-border" style={{ backgroundColor: c }} />
                                                    ))}
                                                </span>
                                            )}
                                        </label>
                                        <p className="text-[11px] text-muted-foreground leading-relaxed">
                                            {matchLogo
                                                ? `The image uses your logo's colours and keeps the ${POSITION_LABELS[logoPos].toLowerCase()} clear for it. Click Generate again after changing this.`
                                                : "Your logo is placed on the image as it is generated."}
                                        </p>
                                    </div>
                                )}
                                <input
                                    ref={logoRef}
                                    type="file"
                                    accept={LOGO_TYPES.join(",")}
                                    className="hidden"
                                    onChange={(e) => { chooseLogo(e.target.files?.[0]); e.target.value = ""; }}
                                />
                            </div>
                        </div>

                        {result && (
                            <div className="flex sm:flex-col items-center gap-2">
                                <button
                                    type="button"
                                    onClick={() => setPreviewOpen(true)}
                                    className="group relative rounded border bg-background overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    aria-label="Preview generated image"
                                    title="Click to preview"
                                >
                                    {shownUrl ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={shownUrl} alt="Generated" className="h-24 w-24 object-cover" />
                                    ) : (
                                        <span className="flex h-24 w-24 items-center justify-center">
                                            <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
                                        </span>
                                    )}
                                    <span className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity">
                                        <Maximize2 className="w-5 h-5 text-white" />
                                    </span>
                                </button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant="secondary"
                                    className="h-7 text-xs"
                                    disabled={inserting || !shownUrl}
                                    onClick={() => void insert()}
                                >
                                    {inserting ? "Adding…" : insertedKey === currentKey ? "Inserted ✓ · add again" : "Insert into body"}
                                </Button>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {result && (
                <Dialog open={previewOpen} onOpenChange={setPreviewOpen}>
                    <DialogContent className="sm:max-w-3xl">
                        <DialogHeader>
                            <DialogTitle>Image preview</DialogTitle>
                            <DialogDescription className="truncate">{result.filename}</DialogDescription>
                        </DialogHeader>
                        <div className="flex items-center justify-center rounded-md border bg-muted/30 p-2">
                            {shownUrl ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img src={shownUrl} alt="Generated preview" className="max-h-[65vh] w-auto object-contain rounded" />
                            ) : (
                                <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
                            )}
                        </div>
                        <DialogFooter>
                            <Button type="button" variant="outline" onClick={() => setPreviewOpen(false)}>Close</Button>
                            <Button
                                type="button"
                                disabled={inserting || !shownUrl}
                                onClick={async () => {
                                    await insert();
                                    setPreviewOpen(false);
                                }}
                            >
                                Insert into body
                            </Button>
                        </DialogFooter>
                    </DialogContent>
                </Dialog>
            )}
        </div>
    );
}
