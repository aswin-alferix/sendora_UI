"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = Array.from({ length: 12 }, (_, m) => new Date(2000, m, 1).toLocaleDateString([], { month: "short" }));
const YEARS_PER_PAGE = 12;

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const sameDay = (a: Date | null | undefined, b: Date | null | undefined) =>
    !!a && !!b && a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

type View = "days" | "months" | "years";

interface MonthCalendarProps {
    value: Date | null;
    onChange: (date: Date) => void;
    /** Days before this are greyed out and can't be picked. */
    minDate?: Date;
    /** Days after this are greyed out and can't be picked. */
    maxDate?: Date;
    /**
     * Turns on year → month → day drilling (click the "Nov · 2026" title).
     * For dates far back, like a birthday.
     */
    yearRange?: { from: number; to: number };
    /** Which view opens first when drilling is on (e.g. "years" for an empty birthday). */
    startView?: View;
    className?: string;
}

const NAV_BUTTON =
    "flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-30";

/** One cell in the year or month grid. */
function GridCell({
    label,
    selected,
    current,
    disabled,
    onClick,
    ariaLabel,
}: {
    label: string;
    selected: boolean;
    current: boolean;
    disabled: boolean;
    onClick: () => void;
    ariaLabel?: string;
}) {
    return (
        <button
            type="button"
            disabled={disabled}
            onClick={onClick}
            aria-pressed={selected}
            aria-label={ariaLabel}
            className={cn(
                "flex h-10 items-center justify-center rounded-lg text-sm font-medium tabular-nums transition-colors",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected
                    ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                    : disabled
                      ? "cursor-not-allowed text-muted-foreground/30"
                      : "text-foreground hover:bg-primary/10 hover:text-primary",
                current && !selected && "text-primary ring-1 ring-inset ring-primary/40"
            )}
        >
            {label}
        </button>
    );
}

/**
 * Month-view date picker: "‹ Nov · 2026 ›" header, Su–Sa columns, 6-week grid.
 * With `yearRange`, the title opens a year grid, then a month grid, then days.
 * Out-of-range days, months and years are faded; the selected one is a solid
 * primary tile; today / this month / this year are outlined.
 */
export function MonthCalendar({ value, onChange, minDate, maxDate, yearRange, startView = "days", className }: MonthCalendarProps) {
    const today = startOfDay(new Date());
    const [view, setView] = useState(() => {
        // Open on the chosen day, else today (kept inside min/max).
        const base = value ?? (minDate && today < minDate ? minDate : maxDate && today > maxDate ? maxDate : today);
        return new Date(base.getFullYear(), base.getMonth(), 1);
    });
    const drill = !!yearRange;
    const [mode, setMode] = useState<View>(drill ? startView : "days");
    const [pageStart, setPageStart] = useState(() => Math.floor(view.getFullYear() / YEARS_PER_PAGE) * YEARS_PER_PAGE);

    const min = minDate ? startOfDay(minDate) : null;
    const max = maxDate ? startOfDay(maxDate) : null;
    const isDisabled = (d: Date) => (min && d < min) || (max && d > max);

    // Year limits: the range, narrowed by min/max dates.
    const minYear = Math.max(yearRange?.from ?? -Infinity, min?.getFullYear() ?? -Infinity);
    const maxYear = Math.min(yearRange?.to ?? Infinity, max?.getFullYear() ?? Infinity);
    const yearOff = (y: number) => y < minYear || y > maxYear;
    const monthOff = (y: number, m: number) => {
        if (yearOff(y)) return true;
        const lastDay = new Date(y, m + 1, 0);
        const firstDay = new Date(y, m, 1);
        return (!!min && lastDay < min) || (!!max && firstDay > max);
    };

    // ── Days view data: 6 rows × 7 days, starting on the Sunday before (or on) the 1st
    const first = new Date(view.getFullYear(), view.getMonth(), 1);
    const gridStart = new Date(first);
    gridStart.setDate(1 - first.getDay());
    const days = Array.from({ length: 42 }, (_, i) => {
        const d = new Date(gridStart);
        d.setDate(gridStart.getDate() + i);
        return d;
    });

    const prevMonthEnd = new Date(view.getFullYear(), view.getMonth(), 0);
    const nextMonthStart = new Date(view.getFullYear(), view.getMonth() + 1, 1);
    const canPrev = (!min || prevMonthEnd >= min) && (!drill || !yearOff(prevMonthEnd.getFullYear()));
    const canNext = (!max || nextMonthStart <= max) && (!drill || !yearOff(nextMonthStart.getFullYear()));
    const shift = (months: number) => setView((v) => new Date(v.getFullYear(), v.getMonth() + months, 1));

    const monthLabel = view.toLocaleDateString([], { month: "short" });
    const viewYear = view.getFullYear();

    const openYears = () => {
        setPageStart(Math.floor(viewYear / YEARS_PER_PAGE) * YEARS_PER_PAGE);
        setMode("years");
    };

    const title = (
        <span className="flex items-center gap-2">
            {monthLabel}
            <span className="h-1 w-1 rounded-full bg-muted-foreground/40" aria-hidden="true" />
            {viewYear}
        </span>
    );

    return (
        <div className={cn("w-[296px] select-none", className)}>
            {mode === "years" ? (
                <>
                    <div className="px-1 pb-3">
                        <p className="flex h-8 items-center text-base font-semibold text-foreground" aria-live="polite">
                            {pageStart} – {pageStart + YEARS_PER_PAGE - 1}
                        </p>
                    </div>
                    <div className="border-t border-border pt-3">
                        <div className="grid grid-cols-4 gap-1.5">
                            {Array.from({ length: YEARS_PER_PAGE }, (_, i) => pageStart + i).map((y) => (
                                <GridCell
                                    key={y}
                                    label={String(y)}
                                    selected={value?.getFullYear() === y}
                                    current={today.getFullYear() === y}
                                    disabled={yearOff(y)}
                                    onClick={() => {
                                        setView(new Date(y, view.getMonth(), 1));
                                        setMode("months");
                                    }}
                                />
                            ))}
                        </div>
                        <div className="mt-3 flex items-center justify-center gap-2 text-xs text-muted-foreground">
                            <button
                                type="button"
                                onClick={() => setPageStart((p) => p - YEARS_PER_PAGE)}
                                disabled={pageStart - 1 < minYear}
                                aria-label="Earlier years"
                                className={NAV_BUTTON}
                            >
                                <ChevronLeft className="h-4 w-4" />
                            </button>
                            scroll years
                            <button
                                type="button"
                                onClick={() => setPageStart((p) => p + YEARS_PER_PAGE)}
                                disabled={pageStart + YEARS_PER_PAGE > maxYear}
                                aria-label="Later years"
                                className={NAV_BUTTON}
                            >
                                <ChevronRight className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                </>
            ) : mode === "months" ? (
                <>
                    <div className="flex items-center justify-between px-1 pb-3">
                        <button
                            type="button"
                            onClick={() => setView((v) => new Date(v.getFullYear() - 1, v.getMonth(), 1))}
                            disabled={yearOff(viewYear - 1)}
                            aria-label="Previous year"
                            className={NAV_BUTTON}
                        >
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        <button
                            type="button"
                            onClick={openYears}
                            className="rounded-lg px-2 py-1 text-base font-semibold text-foreground transition-colors hover:bg-muted"
                            aria-label={`${viewYear}, choose a different year`}
                        >
                            {viewYear}
                        </button>
                        <button
                            type="button"
                            onClick={() => setView((v) => new Date(v.getFullYear() + 1, v.getMonth(), 1))}
                            disabled={yearOff(viewYear + 1)}
                            aria-label="Next year"
                            className={NAV_BUTTON}
                        >
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>
                    <div className="border-t border-border pt-3">
                        <div className="grid grid-cols-4 gap-1.5">
                            {MONTHS.map((m, i) => (
                                <GridCell
                                    key={m}
                                    label={m}
                                    selected={value?.getFullYear() === viewYear && value.getMonth() === i}
                                    current={today.getFullYear() === viewYear && today.getMonth() === i}
                                    disabled={monthOff(viewYear, i)}
                                    ariaLabel={new Date(viewYear, i, 1).toLocaleDateString([], { month: "long", year: "numeric" })}
                                    onClick={() => {
                                        setView(new Date(viewYear, i, 1));
                                        setMode("days");
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                </>
            ) : (
                <>
                    {/* Header */}
                    <div className="flex items-center justify-between px-1 pb-3">
                        <button type="button" onClick={() => shift(-1)} disabled={!canPrev} aria-label="Previous month" className={NAV_BUTTON}>
                            <ChevronLeft className="h-4 w-4" />
                        </button>
                        {drill ? (
                            <button
                                type="button"
                                onClick={openYears}
                                className="rounded-lg px-2 py-1 text-base font-semibold text-foreground transition-colors hover:bg-muted"
                                aria-label={`${view.toLocaleDateString([], { month: "long", year: "numeric" })}, choose month and year`}
                                aria-live="polite"
                            >
                                {title}
                            </button>
                        ) : (
                            <p className="text-base font-semibold text-foreground" aria-live="polite">
                                {title}
                            </p>
                        )}
                        <button type="button" onClick={() => shift(1)} disabled={!canNext} aria-label="Next month" className={NAV_BUTTON}>
                            <ChevronRight className="h-4 w-4" />
                        </button>
                    </div>

                    <div className="border-t border-border pt-3">
                        {/* Weekdays */}
                        <div className="grid grid-cols-7 pb-1">
                            {WEEKDAYS.map((w) => (
                                <span key={w} className="flex h-7 items-center justify-center text-xs font-medium text-muted-foreground/70">
                                    {w}
                                </span>
                            ))}
                        </div>

                        {/* Days */}
                        <div className="grid grid-cols-7 gap-y-1" role="grid">
                            {days.map((d) => {
                                const inMonth = d.getMonth() === view.getMonth();
                                const disabled = isDisabled(d);
                                const selected = sameDay(d, value);
                                const isToday = sameDay(d, today);
                                return (
                                    <button
                                        key={d.toISOString()}
                                        type="button"
                                        disabled={!!disabled}
                                        onClick={() => {
                                            onChange(d);
                                            if (!inMonth) setView(new Date(d.getFullYear(), d.getMonth(), 1));
                                        }}
                                        aria-pressed={selected}
                                        aria-label={d.toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
                                        className={cn(
                                            "mx-auto flex h-9 w-9 items-center justify-center rounded-lg text-sm tabular-nums transition-colors",
                                            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                                            selected
                                                ? "bg-primary font-semibold text-primary-foreground shadow-sm"
                                                : disabled
                                                  ? "cursor-not-allowed text-muted-foreground/30"
                                                  : inMonth
                                                    ? "text-foreground hover:bg-primary/10 hover:text-primary"
                                                    : "text-muted-foreground/40 hover:bg-muted",
                                            isToday && !selected && "font-semibold text-primary ring-1 ring-inset ring-primary/40"
                                        )}
                                    >
                                        {d.getDate()}
                                    </button>
                                );
                            })}
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
