"use client";

import { useId, useMemo, useRef, useState } from "react";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { ChevronDown, Search, X } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";

interface MultiSelectProps {
    options: string[];
    value: string[];
    onChange: (next: string[]) => void;
    id?: string;
    placeholder?: string;
    searchPlaceholder?: string;
    emptyText?: string;
    disabled?: boolean;
    className?: string;
}

/**
 * Field that shows the picked values as removable chips and opens a
 * searchable checkbox list. Looks like an input / Select trigger.
 */
export function MultiSelect({
    options,
    value,
    onChange,
    id,
    placeholder = "Select…",
    searchPlaceholder = "Search…",
    emptyText = "No matches",
    disabled,
    className,
}: MultiSelectProps) {
    const [open, setOpen] = useState(false);
    const [query, setQuery] = useState("");
    const listId = useId();
    const searchRef = useRef<HTMLInputElement>(null);

    const filtered = useMemo(() => {
        const q = query.trim().toLowerCase();
        return q ? options.filter((o) => o.toLowerCase().includes(q)) : options;
    }, [options, query]);

    const toggle = (option: string) =>
        onChange(value.includes(option) ? value.filter((v) => v !== option) : [...value, option]);

    const handleOpenChange = (next: boolean) => {
        setOpen(next);
        if (!next) setQuery("");
    };

    return (
        <PopoverPrimitive.Root open={open} onOpenChange={handleOpenChange}>
            <PopoverPrimitive.Trigger asChild disabled={disabled}>
                {/* A div, not a button: the chips inside have their own remove buttons. */}
                <div
                    id={id}
                    role="combobox"
                    aria-expanded={open}
                    aria-controls={listId}
                    aria-haspopup="listbox"
                    aria-disabled={disabled || undefined}
                    tabIndex={disabled ? -1 : 0}
                    onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") {
                            e.preventDefault();
                            setOpen(true);
                        }
                    }}
                    className={cn(
                        "flex min-h-10 w-full cursor-pointer items-center gap-2 rounded-md border border-input bg-background px-3 py-1.5 text-sm ring-offset-background transition-colors",
                        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
                        open && "border-primary ring-2 ring-primary/20",
                        disabled && "cursor-not-allowed opacity-50",
                        className
                    )}
                >
                    <div className="flex min-w-0 flex-1 flex-wrap gap-1.5">
                        {value.length === 0 ? (
                            <span className="py-1 text-muted-foreground">{placeholder}</span>
                        ) : (
                            value.map((v) => (
                                <span
                                    key={v}
                                    className="inline-flex max-w-full items-center gap-1 rounded-md bg-primary/10 py-0.5 pl-2 pr-1 text-xs font-medium text-primary"
                                >
                                    <span className="truncate">{v}</span>
                                    <button
                                        type="button"
                                        aria-label={`Remove ${v}`}
                                        disabled={disabled}
                                        // Remove without opening the list.
                                        onPointerDown={(e) => e.stopPropagation()}
                                        onClick={(e) => {
                                            e.stopPropagation();
                                            toggle(v);
                                        }}
                                        onKeyDown={(e) => e.stopPropagation()}
                                        className="rounded-sm p-0.5 hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary"
                                    >
                                        <X className="h-3 w-3" />
                                    </button>
                                </span>
                            ))
                        )}
                    </div>
                    <ChevronDown className={cn("h-4 w-4 shrink-0 opacity-50 transition-transform", open && "rotate-180")} />
                </div>
            </PopoverPrimitive.Trigger>

            <PopoverPrimitive.Portal>
                <PopoverPrimitive.Content
                    align="start"
                    sideOffset={6}
                    onOpenAutoFocus={(e) => {
                        e.preventDefault();
                        searchRef.current?.focus();
                    }}
                    // Inside a Dialog, its scroll lock would swallow wheel/touch scrolling of this list.
                    onWheel={(e) => e.stopPropagation()}
                    onTouchMove={(e) => e.stopPropagation()}
                    className="z-50 w-[var(--radix-popover-trigger-width)] rounded-lg border border-border bg-popover p-1.5 text-popover-foreground shadow-lg outline-none data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
                >
                    <div className="relative mb-1.5">
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                        <input
                            ref={searchRef}
                            value={query}
                            onChange={(e) => setQuery(e.target.value)}
                            placeholder={searchPlaceholder}
                            aria-label={searchPlaceholder}
                            className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-2 text-sm outline-none placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/20"
                        />
                    </div>
                    <div id={listId} role="listbox" aria-multiselectable className="max-h-56 overflow-y-auto overscroll-contain">
                        {filtered.length === 0 ? (
                            <p className="px-2 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>
                        ) : (
                            filtered.map((option) => {
                                const checked = value.includes(option);
                                return (
                                    <label
                                        key={option}
                                        role="option"
                                        aria-selected={checked}
                                        className="flex cursor-pointer items-center gap-2.5 rounded-md px-2 py-2 text-sm hover:bg-muted"
                                    >
                                        <Checkbox checked={checked} onCheckedChange={() => toggle(option)} />
                                        <span className="truncate">{option}</span>
                                    </label>
                                );
                            })
                        )}
                    </div>
                </PopoverPrimitive.Content>
            </PopoverPrimitive.Portal>
        </PopoverPrimitive.Root>
    );
}
