"use client";

import { useState } from "react";
import { Check, Download, FileSpreadsheet, FileText, Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Format = "xlsx" | "csv";

const FORMATS: { id: Format; title: string; hint: string; icon: typeof FileText }[] = [
    { id: "xlsx", title: "Excel (.xlsx)", hint: "Best for editing and re-importing", icon: FileSpreadsheet },
    { id: "csv", title: "CSV (.csv)", hint: "Plain text, opens in any tool", icon: FileText },
];

interface ExportContactsDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    total: number;
    /** Downloads the file; resolve true when it worked (the dialog then closes). */
    onExport: (format: Format) => Promise<boolean>;
}

/** Export all contacts as Excel or CSV. */
export function ExportContactsDialog({ open, onOpenChange, total, onExport }: ExportContactsDialogProps) {
    const [format, setFormat] = useState<Format>("xlsx");
    const [exporting, setExporting] = useState(false);

    const handleExport = async () => {
        setExporting(true);
        try {
            if (await onExport(format)) onOpenChange(false);
        } finally {
            setExporting(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={(o) => !exporting && onOpenChange(o)}>
            <DialogContent className="flex flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[480px]">
                <div className="border-b border-border px-6 py-4 pr-12">
                    <DialogTitle className="text-base font-semibold">Export contacts</DialogTitle>
                    <DialogDescription className="mt-0.5 text-[13px]">
                        All {total.toLocaleString()} {total === 1 ? "contact" : "contacts"} with their company, role and groups.
                    </DialogDescription>
                </div>

                <div className="space-y-2.5 px-6 py-5" role="radiogroup" aria-label="File format">
                    {FORMATS.map(({ id, title, hint, icon: Icon }) => {
                        const on = format === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => setFormat(id)}
                                className={cn(
                                    "flex w-full items-center gap-3 rounded-xl border p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                    on ? "border-primary bg-primary/5" : "border-border hover:bg-muted/50"
                                )}
                            >
                                <span className={cn("flex h-10 w-10 items-center justify-center rounded-lg", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                                    <Icon className="h-5 w-5" />
                                </span>
                                <span className="flex-1">
                                    <span className="block text-sm font-semibold text-foreground">{title}</span>
                                    <span className="block text-xs text-muted-foreground">{hint}</span>
                                </span>
                                <span
                                    className={cn(
                                        "flex h-5 w-5 items-center justify-center rounded-full border",
                                        on ? "border-primary bg-primary text-primary-foreground" : "border-input"
                                    )}
                                >
                                    {on && <Check className="h-3 w-3" />}
                                </span>
                            </button>
                        );
                    })}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/30 px-6 py-3.5">
                    <Button type="button" variant="outline" className="h-9 rounded-lg" onClick={() => onOpenChange(false)} disabled={exporting}>
                        Cancel
                    </Button>
                    <Button type="button" className="h-9 rounded-lg" onClick={handleExport} disabled={exporting || total === 0}>
                        {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
                        {exporting ? "Exporting…" : "Export"}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
