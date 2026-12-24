import { cn } from "@/lib/utils";

/** Stable small hash so the same name always gets the same colour. */
function hashOf(seed: string) {
    let h = 0;
    for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
    return Math.abs(h);
}

/** "Prabakaran Ravichandran" → "PR", "Aswin" → "AS", "jane.doe@x.com" → "JD". */
export function initialsOf(nameOrEmail: string) {
    const base = nameOrEmail.includes("@") ? nameOrEmail.split("@")[0] : nameOrEmail;
    const words = base.split(/[\s._-]+/).filter(Boolean);
    if (words.length >= 2) return (words[0][0] + words[words.length - 1][0]).toUpperCase();
    return (words[0] ?? "?").slice(0, 2).toUpperCase();
}

// Solid mid-tone fills: white initials stay readable on all of them, in light and dark.
const AVATAR_TONES = [
    "bg-blue-600",
    "bg-emerald-600",
    "bg-violet-600",
    "bg-amber-600",
    "bg-rose-600",
    "bg-cyan-700",
    "bg-fuchsia-600",
    "bg-teal-700",
    "bg-indigo-600",
    "bg-pink-600",
    "bg-orange-600",
    "bg-sky-700",
];

/** Round avatar with white initials on a solid colour picked from the name. */
export function PersonAvatar({ name, seed, className }: { name: string; seed?: string; className?: string }) {
    return (
        <span
            aria-hidden="true"
            className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold tracking-wide text-white shadow-sm",
                AVATAR_TONES[hashOf((seed ?? name).toLowerCase()) % AVATAR_TONES.length],
                className
            )}
        >
            {initialsOf(name)}
        </span>
    );
}

// Dot colours for role tags (outlined pill + coloured dot, so roles read differently from groups).
const ROLE_DOTS: Record<string, string> = {
    employee: "bg-blue-500",
    client: "bg-emerald-500",
    contractor: "bg-amber-500",
    consultant: "bg-violet-500",
    others: "bg-slate-400",
};
const EXTRA_DOTS = ["bg-rose-500", "bg-cyan-500", "bg-fuchsia-500", "bg-teal-500", "bg-orange-500"];

/** Role: outlined pill with a coloured dot. */
export function RoleTag({ role }: { role: string }) {
    const dot = ROLE_DOTS[role.toLowerCase()] ?? EXTRA_DOTS[hashOf(role.toLowerCase()) % EXTRA_DOTS.length];
    return (
        <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-border bg-card px-2.5 py-0.5 text-xs font-medium text-foreground">
            <span className={cn("h-1.5 w-1.5 rounded-full", dot)} aria-hidden="true" />
            {role}
        </span>
    );
}

// Groups: filled tonal pills. Light: pale fill + dark text. Dark: deeper fill + light text.
// `[.dark_&]:` keys off the app theme class on <html> directly, so tags never pick up the OS theme.
const GROUP_TONES = [
    "bg-blue-100 text-blue-800 [.dark_&]:bg-blue-500/20 [.dark_&]:text-blue-200",
    "bg-emerald-100 text-emerald-800 [.dark_&]:bg-emerald-500/20 [.dark_&]:text-emerald-200",
    "bg-violet-100 text-violet-800 [.dark_&]:bg-violet-500/20 [.dark_&]:text-violet-200",
    "bg-amber-100 text-amber-900 [.dark_&]:bg-amber-500/20 [.dark_&]:text-amber-200",
    "bg-rose-100 text-rose-800 [.dark_&]:bg-rose-500/20 [.dark_&]:text-rose-200",
    "bg-cyan-100 text-cyan-800 [.dark_&]:bg-cyan-500/20 [.dark_&]:text-cyan-200",
    "bg-fuchsia-100 text-fuchsia-800 [.dark_&]:bg-fuchsia-500/20 [.dark_&]:text-fuchsia-200",
    "bg-teal-100 text-teal-800 [.dark_&]:bg-teal-500/20 [.dark_&]:text-teal-200",
];

export function groupTone(group: string) {
    return GROUP_TONES[hashOf(group.toLowerCase()) % GROUP_TONES.length];
}

/** Group: filled tonal pill. */
export function GroupTag({ group, className }: { group: string; className?: string }) {
    return (
        <span className={cn("inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold", groupTone(group), className)}>
            {group}
        </span>
    );
}
