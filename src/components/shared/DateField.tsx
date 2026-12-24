"use client";

import { useRef, useState, type ReactNode } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { CalendarDays } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { MonthCalendar } from "@/components/shared/MonthCalendar";
import { cn } from "@/lib/utils";

/** "YYYY-MM-DD" ↔ local Date (no time zone shift). */
export function parseIsoDate(value: string | null | undefined): Date | null {
    const m = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}
export function toIsoDate(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const pad2 = (n: number) => String(n).padStart(2, "0");
/** Date → "DD-MM-YYYY" (what the field shows and accepts). */
const toDisplay = (d: Date) => `${pad2(d.getDate())}-${pad2(d.getMonth() + 1)}-${d.getFullYear()}`;

/** Keeps digits only and adds the dashes as you type: "1405199" → "14-05-199". */
function maskInput(raw: string): string {
    const digits = raw.replace(/\D/g, "").slice(0, 8);
    if (digits.length <= 2) return digits;
    if (digits.length <= 4) return `${digits.slice(0, 2)}-${digits.slice(2)}`;
    return `${digits.slice(0, 2)}-${digits.slice(2, 4)}-${digits.slice(4)}`;
}

/** "DD-MM-YYYY" → Date, or null if it isn't a real calendar date. */
function parseDisplay(text: string): Date | null {
    const m = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
    if (!m) return null;
    const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(y, mo - 1, d);
    return date.getFullYear() === y && date.getMonth() === mo - 1 && date.getDate() === d ? date : null;
}

interface DateFieldProps {
    id?: string;
    /** "YYYY-MM-DD", or empty for no date. */
    value: string;
    onChange: (value: string) => void;
    maxDate?: Date;
    minDate?: Date;
    /** Years offered in the calendar's year grid. */
    yearRange: { from: number; to: number };
    /** Calendar view to open on when no date is set ("years" suits a birthday). */
    emptyStartView?: "days" | "months" | "years";
    /** Small text under the field (hidden while there's an error). */
    hint?: ReactNode;
    disabled?: boolean;
}

/**
 * Date input: type DD-MM-YYYY (dashes are added for you) or pick from the
 * calendar (year → month → day). Out-of-range or impossible dates show a
 * message and aren't applied.
 */
export function DateField({ id, value, onChange, maxDate, minDate, yearRange, emptyStartView = "days", hint, disabled }: DateFieldProps) {
    const [open, setOpen] = useState(false);
    /** What's typed but not applied yet; null = show the saved value. */
    const [draft, setDraft] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const anchorRef = useRef<HTMLDivElement>(null);
    const date = parseIsoDate(value);
    const text = draft ?? (date ? toDisplay(date) : "");

    const outOfRange = (d: Date) =>
        (minDate && d < new Date(minDate.getFullYear(), minDate.getMonth(), minDate.getDate())) || (maxDate && d > maxDate);
    const rangeMessage = () =>
        minDate && maxDate
            ? `Pick a date between ${toDisplay(minDate)} and ${toDisplay(maxDate)}.`
            : maxDate
              ? `Pick a date on or before ${toDisplay(maxDate)}.`
              : `Pick a date on or after ${toDisplay(minDate!)}.`;

    /** Apply the typed text if it's a full, valid date. */
    const commit = (raw: string, final: boolean) => {
        if (raw === "") {
            setDraft(null);
            setError(null);
            if (value) onChange("");
            return;
        }
        if (raw.length < 10) {
            if (final) setError("Enter the full date as DD-MM-YYYY.");
            return;
        }
        const d = parseDisplay(raw);
        if (!d) return setError("That date doesn't exist. Use DD-MM-YYYY.");
        if (outOfRange(d)) return setError(rangeMessage());
        setDraft(null);
        setError(null);
        onChange(toIsoDate(d));
    };

    return (
        <div className="space-y-1">
            <Popover open={open} onOpenChange={setOpen}>
                <PopoverPrimitive.Anchor asChild>
                    <div
                        ref={anchorRef}
                        className={cn(
                            "flex h-11 w-full items-center rounded-lg border bg-background pl-3.5 pr-1.5 text-sm transition-colors",
                            error ? "border-destructive" : "border-border hover:border-primary/40",
                            (open || error) && "ring-2",
                            error ? "ring-destructive/20" : open && "border-primary ring-primary/20",
                            disabled && "cursor-not-allowed opacity-50"
                        )}
                    >
                        <input
                            id={id}
                            value={text}
                            disabled={disabled}
                            inputMode="numeric"
                            autoComplete="off"
                            placeholder="DD-MM-YYYY"
                            aria-invalid={!!error}
                            aria-describedby={error && id ? `${id}-error` : undefined}
                            onClick={() => setOpen(true)}
                            onChange={(e) => {
                                const masked = maskInput(e.target.value);
                                setDraft(masked);
                                setError(null);
                                if (masked.length === 10 || masked === "") commit(masked, false);
                            }}
                            onBlur={() => draft !== null && commit(draft, true)}
                            onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                    e.preventDefault();
                                    if (draft !== null) commit(draft, true);
                                    setOpen(false);
                                } else if (e.key === "ArrowDown") {
                                    setOpen(true);
                                } else if (e.key === "Escape") {
                                    setOpen(false);
                                }
                            }}
                            className="h-full min-w-0 flex-1 bg-transparent tabular-nums tracking-wide outline-none placeholder:tracking-normal placeholder:text-muted-foreground"
                        />
                        <PopoverTrigger asChild disabled={disabled}>
                            <button
                                type="button"
                                aria-label="Open calendar"
                                className={cn(
                                    "flex h-8 w-8 items-center justify-center rounded-md transition-colors hover:bg-primary/10",
                                    open ? "text-primary" : "text-muted-foreground hover:text-primary"
                                )}
                            >
                                <CalendarDays className="h-4 w-4" />
                            </button>
                        </PopoverTrigger>
                    </div>
                </PopoverPrimitive.Anchor>
                <PopoverContent
                    align="start"
                    className="w-auto rounded-xl p-3"
                    // Keep typing in the input while the calendar is open.
                    onOpenAutoFocus={(e) => e.preventDefault()}
                    onInteractOutside={(e) => {
                        if (anchorRef.current?.contains(e.target as Node)) e.preventDefault();
                    }}
                >
                    <MonthCalendar
                        // Re-open on the typed/picked date.
                        key={value || "empty"}
                        value={date}
                        onChange={(d) => {
                            setDraft(null);
                            setError(null);
                            onChange(toIsoDate(d));
                            setOpen(false);
                        }}
                        minDate={minDate}
                        maxDate={maxDate}
                        yearRange={yearRange}
                        startView={date ? "days" : emptyStartView}
                    />
                    {date && (
                        <div className="mt-2 flex justify-end border-t border-border pt-2">
                            <button
                                type="button"
                                onClick={() => {
                                    setDraft(null);
                                    setError(null);
                                    onChange("");
                                    setOpen(false);
                                }}
                                className="rounded-md px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
                            >
                                Clear date
                            </button>
                        </div>
                    )}
                </PopoverContent>
            </Popover>
            {error ? (
                <p id={id ? `${id}-error` : undefined} className="text-xs text-destructive" role="alert">
                    {error}
                </p>
            ) : (
                hint && <p className="text-xs text-muted-foreground">{hint}</p>
            )}
        </div>
    );
}
