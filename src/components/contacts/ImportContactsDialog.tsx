"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2, Upload, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const ACCEPT = ".csv,.xlsx";
const isAccepted = (f: File) => /\.(csv|xlsx)$/i.test(f.name);
const sizeLabel = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

interface ImportContactsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    onDownloadTemplate: (format: "xlsx" | "csv") => void;
    /** Uploads the file; resolve true when it worked (the dialog then closes). */
    onImport: (file: File) => Promise<boolean>;
}

/** Import contacts from Excel/CSV: template download, drop zone, Import. */
export function ImportContactsDialog({ open, onOpenChange, onDownloadTemplate, onImport }: ImportContactsDialogProps) {
    const inputRef = useRef<HTMLInputElement>(null);
    const [file, setFile] = useState<File | null>(null);
    const [dragOver, setDragOver] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [importing, setImporting] = useState(false);

    const pick = (f: File | undefined | null) => {
        if (!f) return;
        if (!isAccepted(f)) {
            setError("That file type isn't supported. Use an Excel (.xlsx) or CSV (.csv) file.");
            return;
        }
        setError(null);
        setFile(f);
    };

    const close = (next: boolean) => {
        if (importing) return;
        if (!next) {
            setFile(null);
            setError(null);
        }
        onOpenChange(next);
    };

    const handleImport = async () => {
        if (!file) return;
        setImporting(true);
        try {
            const ok = await onImport(file);
            if (ok) {
                setFile(null);
                onOpenChange(false);
            }
        } finally {
            setImporting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={close}>
            <DialogContent className="flex flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[560px]">
                <div className="border-b border-border px-6 py-4 pr-12">
                    <DialogTitle className="text-base font-semibold">Import contacts from Excel or CSV</DialogTitle>
                    <DialogDescription className="sr-only">Upload a file to add many contacts at once.</DialogDescription>
                </div>

                <div className="space-y-4 px-6 py-5">
                    {/* Template */}
                    <div className="flex flex-col gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 sm:flex-row sm:items-center">
                        <FileSpreadsheet className="h-5 w-5 shrink-0 text-primary" />
                        <p className="flex-1 text-sm text-foreground">
                            New here? Start with the contacts template. It has the right columns, example rows and, in Excel, a Role dropdown
                            with your roles.
                        </p>
                        <div className="flex shrink-0 gap-2">
                            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 rounded-lg border-primary/30 bg-card text-primary hover:bg-primary/10 hover:text-primary" onClick={() => onDownloadTemplate("xlsx")}>
                                <Download className="h-3.5 w-3.5" />
                                Excel
                            </Button>
                            <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 rounded-lg border-primary/30 bg-card text-primary hover:bg-primary/10 hover:text-primary" onClick={() => onDownloadTemplate("csv")}>
                                <Download className="h-3.5 w-3.5" />
                                CSV
                            </Button>
                        </div>
                    </div>

                    <p className="text-xs leading-relaxed text-muted-foreground">
                        <span className="font-semibold text-foreground">Already in your contacts?</span> Rows whose email you already have
                        are skipped, not overwritten. Rows with problems (for example a missing or invalid email) are skipped too, and
                        listed after the import.
                    </p>

                    {/* Drop zone */}
                    {file ? (
                        <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-4">
                            <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <FileSpreadsheet className="h-5 w-5" />
                            </span>
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-foreground">{file.name}</p>
                                <p className="text-xs text-muted-foreground">{sizeLabel(file.size)}</p>
                            </div>
                            <Button type="button" variant="ghost" size="icon-sm" aria-label="Remove file" onClick={() => setFile(null)} disabled={importing}>
                                <X className="h-4 w-4" />
                            </Button>
                        </div>
                    ) : (
                        <div
                            role="button"
                            tabIndex={0}
                            onClick={() => inputRef.current?.click()}
                            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
                            onDragOver={(e) => {
                                e.preventDefault();
                                setDragOver(true);
                            }}
                            onDragLeave={() => setDragOver(false)}
                            onDrop={(e) => {
                                e.preventDefault();
                                setDragOver(false);
                                pick(e.dataTransfer.files?.[0]);
                            }}
                            className={cn(
                                "flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/40"
                            )}
                        >
                            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
                                <Upload className="h-5 w-5" />
                            </span>
                            <p className="text-sm font-medium text-foreground">
                                Drop your file here or <span className="text-primary underline-offset-2 hover:underline">browse</span>
                            </p>
                            <p className="text-xs text-muted-foreground">Excel (.xlsx) or CSV (.csv), using the contacts template</p>
                        </div>
                    )}
                    <input
                        ref={inputRef}
                        type="file"
                        accept={ACCEPT}
                        className="hidden"
                        onChange={(e) => {
                            pick(e.target.files?.[0]);
                            e.target.value = "";
                        }}
                    />
                    {error && <p className="text-xs text-destructive">{error}</p>}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-3.5">
                    <Button type="button" variant="outline" className="h-9 rounded-lg" onClick={() => close(false)} disabled={importing}>
                        Cancel
                    </Button>
                    <Button type="button" className="h-9 rounded-lg" onClick={handleImport} disabled={!file || importing}>
                        {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
                        {importing ? "Importing…" : "Import"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
