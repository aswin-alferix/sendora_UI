"use client";

import { motion } from "framer-motion";
import {
    Briefcase,
    ExternalLink,
    Pencil,
    RefreshCw,
    Building2,
    Mail,
    Mailbox,
    Signature,
    User,
    UserCircle,
    Info,
    Settings,
} from "lucide-react";
import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { PersonAvatar } from "@/components/shared/Identity";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { refreshMicrosoftPhoto, useMicrosoftPhoto } from "@/lib/microsoft-photo";
import { PageHeader } from "@/components/shared/PageHeader";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SignatureManager } from "@/components/settings/SignatureManager";
import { MailProviderConfig } from "@/components/settings/MailProviderConfig";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { DateField, parseIsoDate } from "@/components/shared/DateField";
import { useToast } from "@/hooks/use-toast";
import { backend } from "@/lib/axios";

// ─── Microsoft logo ──────────────────────────────────────────────────────────

function MicrosoftLogo({ className = "" }: { className?: string }) {
    return (
        <svg
            className={className}
            width="20"
            height="20"
            viewBox="0 0 23 23"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
        >
            <rect x="0" y="0" width="10" height="10" fill="#F25022" />
            <rect x="13" y="0" width="10" height="10" fill="#7FBA00" />
            <rect x="0" y="13" width="10" height="10" fill="#00A4EF" />
            <rect x="13" y="13" width="10" height="10" fill="#FFB900" />
        </svg>
    );
}

// ─── Read-only profile field ─────────────────────────────────────────────────

function ProfileField({
    label,
    value,
    icon: Icon,
}: {
    label: string;
    value: string;
    icon: typeof Mail;
}) {
    return (
        <div className="space-y-1.5">
            <Label className="text-sm font-medium text-foreground">{label}</Label>
            {/* Read-only: comes from Microsoft. */}
            <div className="flex h-11 items-center gap-2.5 rounded-lg border border-border bg-background px-3.5 text-sm" aria-readonly>
                <Icon className="h-4 w-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{value || "—"}</span>
            </div>
        </div>
    );
}

// ─── Important dates (entered by the user, saved in Sendora) ─────────────────

const THIS_YEAR = new Date().getFullYear();

/** Whole years and months from the joining date to today, e.g. "2 years 4 months". */
function experienceSince(joined: Date | null, today = new Date()): string | null {
    if (!joined) return null;
    let months = (today.getFullYear() - joined.getFullYear()) * 12 + (today.getMonth() - joined.getMonth());
    if (today.getDate() < joined.getDate()) months -= 1;
    if (months < 0) return null;
    const years = Math.floor(months / 12);
    const rest = months % 12;
    if (years === 0 && rest === 0) return "Less than a month";
    const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
    return [years && plural(years, "year"), rest && plural(rest, "month")].filter(Boolean).join(" ");
}

function ImportantDates({
    initialDob,
    initialDoj,
    onSaved,
}: {
    initialDob: string;
    initialDoj: string;
    onSaved: () => Promise<void>;
}) {
    const { toast } = useToast();
    const [dob, setDob] = useState(initialDob);
    const [doj, setDoj] = useState(initialDoj);
    const [saving, setSaving] = useState(false);
    const dirty = dob !== initialDob || doj !== initialDoj;

    // Same limits as the API, so users rarely hit a 400:
    // birth within 100 years, joining within 60, neither after today, joining strictly after birth.
    const today = new Date();
    const yearsAgo = (n: number) => new Date(today.getFullYear() - n, today.getMonth(), today.getDate());
    const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
    const dobDate = parseIsoDate(dob);
    const dojDate = parseIsoDate(doj);
    const experience = experienceSince(dojDate, today);
    const dobMax = dojDate && addDays(dojDate, -1) < today ? addDays(dojDate, -1) : today;
    const dojMin = dobDate && addDays(dobDate, 1) > yearsAgo(60) ? addDays(dobDate, 1) : yearsAgo(60);

    const handleSave = async () => {
        if (!dirty || saving) return;
        setSaving(true);
        try {
            // Only what changed; null clears a date.
            const body: Record<string, string | null> = {};
            if (dob !== initialDob) body.dateOfBirth = dob || null;
            if (doj !== initialDoj) body.dateOfJoining = doj || null;
            await backend.patch("/api/users/me", body);
            await onSaved();
            toast({ title: "Profile updated", description: "Your dates have been saved.", variant: "success" });
        } catch (err) {
            toast({ title: "Couldn't save", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                    <Label htmlFor="profile-dob" className="text-sm font-medium text-foreground">Date of Birth</Label>
                    <DateField
                        id="profile-dob"
                        value={dob}
                        onChange={setDob}
                        emptyStartView="years"
                        minDate={yearsAgo(100)}
                        maxDate={dobMax}
                        yearRange={{ from: THIS_YEAR - 100, to: THIS_YEAR }}
                    />
                </div>
                <div className="space-y-1.5">
                    <Label htmlFor="profile-doj" className="text-sm font-medium text-foreground">
                        Work Anniversary <span className="font-normal text-muted-foreground">(Date of Joining)</span>
                    </Label>
                    <DateField
                        id="profile-doj"
                        value={doj}
                        onChange={setDoj}
                        minDate={dojMin}
                        maxDate={today}
                        yearRange={{ from: THIS_YEAR - 60, to: THIS_YEAR }}
                        hint={experience && (
                            <>
                                Experience: <span className="font-medium text-foreground">{experience}</span>
                            </>
                        )}
                    />
                </div>
            </div>
            {dirty && (
                <div className="flex justify-end gap-2">
                    <Button
                        type="button"
                        variant="outline"
                        className="h-9 rounded-lg"
                        disabled={saving}
                        onClick={() => {
                            setDob(initialDob);
                            setDoj(initialDoj);
                        }}
                    >
                        Cancel
                    </Button>
                    <Button type="button" className="h-9 rounded-lg" onClick={handleSave} disabled={saving}>
                        {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                        {saving ? "Saving…" : "Save changes"}
                    </Button>
                </div>
            )}
        </div>
    );
}

const SETTINGS_TABS = [
    { value: "profile", label: "Profile", icon: User },
    { value: "email", label: "Email", icon: Mailbox },
    { value: "signatures", label: "Email Signature", icon: Signature },
] as const;
type SettingsTab = (typeof SETTINGS_TABS)[number]["value"];
/** Older links used ?tab=mail. */
const TAB_ALIASES: Record<string, SettingsTab> = { mail: "email" };

// ─── Component ────────────────────────────────────────────────────────────────

export default function SettingsPage() {
    const { user, reloadUser } = useAuth();
    const router = useRouter();
    const { toast } = useToast();
    const photo = useMicrosoftPhoto(user);
    const [refreshingPhoto, setRefreshingPhoto] = useState(false);
    const handleRefreshPhoto = async () => {
        if (!user) return;
        setRefreshingPhoto(true);
        const result = await refreshMicrosoftPhoto(user.id, user.email, true);
        setRefreshingPhoto(false);
        if (result === "updated") {
            toast({ title: "Photo refreshed", description: "Showing your latest Microsoft 365 profile photo.", variant: "success" });
        } else if (result === "none") {
            toast({ title: "No photo set", description: "Your Microsoft 365 account doesn't have a profile photo yet." });
        } else {
            toast({
                title: "Couldn't load your photo",
                description: "Sign out and sign back in with Microsoft, then try again.",
                variant: "destructive",
            });
        }
    };
    const searchParams = useSearchParams();

    // ?tab=… lets other parts of the app (Compose, Bulk Send) open a specific tab.
    const requested = searchParams.get("tab") ?? "";
    const activeTab: SettingsTab =
        TAB_ALIASES[requested] ?? SETTINGS_TABS.find((t) => t.value === requested)?.value ?? "profile";
    const handleTabChange = (value: string) => router.replace(`/settings?tab=${value}`, { scroll: false });

    const fullName = user ? `${user.firstName} ${user.lastName}`.trim() || "Microsoft User" : "—";
    const email = user?.email ?? "—";
    // Only shown when the account has one; Sendora doesn't receive a company for every user.
    const company = user?.company?.trim();
    // From the saved joining date (the field below shows the live value while editing).
    const experience = experienceSince(parseIsoDate(user?.dateOfJoining));

    return (
        <div className="px-4 py-6 md:px-8">
            <PageHeader icon={Settings} title="Settings" description="Manage your account and preferences" />

            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
                <Tabs value={activeTab} onValueChange={handleTabChange} className="space-y-6">
                    {/* Tabs styled like the table toolbar buttons (Search / Filter / Export) */}
                    <TabsList className="h-auto w-full justify-start gap-2 overflow-x-auto bg-transparent p-0.5">
                        {SETTINGS_TABS.map(({ value, label, icon: Icon }) => (
                            <TabsTrigger
                                key={value}
                                value={value}
                                className="h-9 gap-2 rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-foreground shadow-sm transition-colors hover:bg-muted/60 data-[state=active]:border-primary/40 data-[state=active]:bg-primary/10 data-[state=active]:text-primary data-[state=active]:shadow-sm [&_svg]:size-4"
                            >
                                <Icon />
                                {label}
                            </TabsTrigger>
                        ))}
                    </TabsList>

                    <TabsContent value="profile" className="mt-0">
                        {/* ── Profile (read-only from Microsoft) ─────────────── */}
                        <section className="bg-card rounded-2xl border border-border shadow-card p-5">
                            <div className="grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
                                {/* Summary */}
                                <div className="relative flex flex-col items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br from-primary/10 via-primary/5 to-transparent px-6 py-8 text-center">
                                    <div
                                        aria-hidden
                                        className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-2xl"
                                    />
                                    <div className="relative">
                                        {photo ? (
                                            // eslint-disable-next-line @next/next/no-img-element -- data URL from Microsoft Graph
                                            <img
                                                src={photo}
                                                alt={`${fullName}'s profile photo`}
                                                className="h-20 w-20 rounded-full object-cover shadow-sm ring-4 ring-card"
                                            />
                                        ) : (
                                            <PersonAvatar name={fullName} seed={email} className="h-20 w-20 text-2xl ring-4 ring-card" />
                                        )}
                                        {/* Edit: the photo lives in Microsoft 365 */}
                                        <DropdownMenu>
                                            <DropdownMenuTrigger asChild>
                                                <button
                                                    type="button"
                                                    aria-label="Edit profile photo"
                                                    title="Edit profile photo"
                                                    className="absolute -bottom-0.5 -right-0.5 flex h-7 w-7 items-center justify-center rounded-full border-2 border-card bg-card text-primary shadow-md transition-colors hover:bg-primary hover:text-primary-foreground"
                                                >
                                                    {refreshingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Pencil className="h-3.5 w-3.5" />}
                                                </button>
                                            </DropdownMenuTrigger>
                                            <DropdownMenuContent align="center" className="w-60">
                                                <DropdownMenuItem asChild>
                                                    <a href="https://myaccount.microsoft.com" target="_blank" rel="noopener noreferrer">
                                                        <ExternalLink className="mr-2 h-4 w-4" />
                                                        Change photo in Microsoft
                                                    </a>
                                                </DropdownMenuItem>
                                                <DropdownMenuItem onClick={handleRefreshPhoto} disabled={refreshingPhoto}>
                                                    <RefreshCw className="mr-2 h-4 w-4" />
                                                    Refresh photo
                                                </DropdownMenuItem>
                                            </DropdownMenuContent>
                                        </DropdownMenu>
                                    </div>
                                    <p className="relative mt-4 text-lg font-semibold text-foreground">{fullName}</p>
                                    <p className="relative max-w-full truncate text-sm text-muted-foreground">{email}</p>
                                    {experience && (
                                        <span className="relative mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                                            <Briefcase className="h-3.5 w-3.5" />
                                            {experience} of experience
                                        </span>
                                    )}
                                    {company && (
                                        <span className="relative mt-3 inline-flex items-center gap-1.5 rounded-md bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                                            <Building2 className="h-3.5 w-3.5" />
                                            {company}
                                        </span>
                                    )}
                                </div>

                                {/* Details */}
                                <div className="min-w-0 space-y-5 lg:border-l lg:border-border lg:pl-6">
                                    <div className="flex items-start justify-between gap-4">
                                        <div>
                                            <h3 className="text-base font-semibold">Profile Details</h3>
                                            <p className="text-body-sm text-muted-foreground">Your basic account information.</p>
                                        </div>
                                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1.5 text-xs font-medium shadow-sm">
                                            <MicrosoftLogo className="h-3.5 w-3.5" />
                                            Microsoft Entra
                                        </span>
                                    </div>

                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <ProfileField label="Full Name" value={fullName} icon={UserCircle} />
                                        <ProfileField label="Email Address" value={email} icon={Mail} />
                                    </div>

                                    {user && (
                                        // Keyed by the saved values so the form resets after a save or reload.
                                        <ImportantDates
                                            key={`${user.id}:${user.dateOfBirth ?? ""}:${user.dateOfJoining ?? ""}`}
                                            initialDob={user.dateOfBirth ?? ""}
                                            initialDoj={user.dateOfJoining ?? ""}
                                            onSaved={reloadUser}
                                        />
                                    )}

                                    <div className="flex items-start gap-2.5 rounded-lg bg-muted/50 px-3.5 py-3 text-xs text-muted-foreground">
                                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                                        <span>
                                            To update your name or email, edit your profile at{" "}
                                            <a
                                                href="https://myaccount.microsoft.com"
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="font-medium text-primary underline underline-offset-2 hover:text-primary/80"
                                            >
                                                myaccount.microsoft.com
                                            </a>
                                            . Changes sync automatically on next sign-in.
                                        </span>
                                    </div>
                                </div>
                            </div>
                        </section>
                    </TabsContent>

                    <TabsContent value="signatures" className="mt-0">
                        {/* Multi-signature manager */}
                        <div className="bg-card rounded-2xl border border-border shadow-card p-5">
                            <SignatureManager />
                        </div>
                    </TabsContent>

                    <TabsContent value="email" className="mt-0">
                        {/* ── Mail provider (sender used by Compose and Bulk Send) ── */}
                        <div className="bg-card rounded-2xl border border-border shadow-card p-5">
                            <MailProviderConfig />
                        </div>
                    </TabsContent>
                </Tabs>
            </motion.div>
        </div>
    );
}
