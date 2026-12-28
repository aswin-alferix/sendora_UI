"use client";

import { useEffect, useState, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
    Mail,
    Send,
    Cloud,
    CheckCircle2,
    AlertCircle,
    Loader2,
    Check,
    KeyRound,
    Building2,
    Link2,
    Unlink,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { apiErrorMessage, useAuth } from "@/contexts/AuthContext";
import { anyStatus, backend, goToLogin, refreshSession } from "@/lib/axios";

// ─── Types ────────────────────────────────────────────────────────────────

export type ProviderId = "sendgrid" | "resend" | "ses" | "graph";

/**
 * What the browser keeps (localStorage). API keys are NOT here: they're saved
 * on the server, encrypted, and the API adds them when sending.
 */
export interface MailConfigState {
    provider: ProviderId;
    fromName: string;
    fromEmail: string;
}

export const MAIL_CONFIG_STORAGE_KEY = "sendora_mail_config";

const defaultConfig: MailConfigState = {
    provider: "graph",
    fromName: "",
    fromEmail: "",
};

type KeyProvider = "resend" | "sendgrid";
type KeyStatus = Record<KeyProvider, { saved: boolean; hint?: string }>;

const NO_KEYS: KeyStatus = { resend: { saved: false }, sendgrid: { saved: false } };

/** Older versions kept API keys in localStorage; move them to the server and drop them here. */
async function migrateStoredKeys(stored: Record<string, unknown>): Promise<boolean> {
    const legacy: Array<[KeyProvider, unknown]> = [
        ["resend", stored.resendApiKey],
        ["sendgrid", stored.sendgridApiKey],
    ];
    let moved = false;
    for (const [provider, key] of legacy) {
        if (typeof key === "string" && key.trim()) {
            await backend.post("/api/mail/credentials", { provider, apiKey: key.trim() });
            moved = true;
        }
    }
    return moved;
}

/** Only the fields MailConfigState keeps; anything else (old keys) is dropped. */
const toStoredConfig = (c: MailConfigState): MailConfigState => ({
    provider: c.provider,
    fromName: c.fromName,
    fromEmail: c.fromEmail,
});

// ─── Provider catalog ─────────────────────────────────────────────────────

const providers: Array<{
    id: ProviderId;
    name: string;
    description: string;
    icon: typeof Mail;
    accent: string;
    docsUrl: string;
    /** Shown but can't be picked yet. */
    comingSoon?: boolean;
}> = [
    {
        id: "resend",
        name: "Resend",
        description: "Email for developers",
        icon: Send,
        accent: "bg-zinc-900 dark:bg-zinc-700",
        docsUrl: "https://resend.com/api-keys",
    },
    {
        id: "sendgrid",
        name: "SendGrid",
        description: "Twilio's email API",
        icon: Mail,
        accent: "bg-sky-500",
        docsUrl: "https://app.sendgrid.com/settings/api_keys",
    },
    {
        id: "ses",
        name: "AWS SES",
        description: "Amazon Simple Email Service",
        icon: Cloud,
        accent: "bg-amber-500",
        docsUrl: "https://console.aws.amazon.com/ses",
        comingSoon: true,
    },
    {
        id: "graph",
        name: "Microsoft 365",
        description: "Send from your own Microsoft 365 mailbox",
        icon: Building2,
        accent: "bg-blue-600",
        docsUrl: "",
    },
];

/**
 * Providers offered right now. Only Microsoft 365 for the moment; add "resend" /
 * "sendgrid" back here to show them again (their setup UI is still below).
 */
const ENABLED_PROVIDERS: ProviderId[] = ["graph"];

/** The provider to actually send with: a saved provider that's hidden now falls back to Microsoft 365. */
export function effectiveProvider(provider: ProviderId | undefined): ProviderId {
    return provider && ENABLED_PROVIDERS.includes(provider) ? provider : ENABLED_PROVIDERS[0];
}
const visibleProviders = providers.filter((p) => ENABLED_PROVIDERS.includes(p.id));

/** Where "Connect mailbox" comes back to (the Email tab of Settings). */
const CONNECT_RETURN_TO = "/settings?tab=email";

/** Full-page redirect to Microsoft to link the signed-in user's own mailbox. */
export function connectMailboxUrl(returnTo = CONNECT_RETURN_TO): string {
    return `/api/auth/microsoft/connect?returnTo=${encodeURIComponent(returnTo)}`;
}

/** Messages for ?ms_error=… after the Microsoft redirect. */
const MS_ERRORS: Record<string, string> = {
    access_denied: "The Microsoft sign-in was cancelled, so your mailbox wasn't connected.",
    already_linked: "That Microsoft account is already connected to another Sendora user.",
    not_configured: "Connecting a mailbox isn't set up on the server yet (AZURE_AD_CLIENT_ID and AZURE_AD_CLIENT_SECRET in sendors_API/.env).",
    session_expired: "Your Sendora session expired. Sign in again, then connect your mailbox.",
};

// ─── Component ────────────────────────────────────────────────────────────

export function MailProviderConfig() {
    const [config, setConfig] = useState<MailConfigState>(defaultConfig);
    // Keys typed in this session; empty = keep the one already saved.
    const [keyInputs, setKeyInputs] = useState<Record<KeyProvider, string>>({ resend: "", sendgrid: "" });
    const [savedKeys, setSavedKeys] = useState<KeyStatus>(NO_KEYS);
    const [hydrated, setHydrated] = useState(false);
    /** The config as last saved — Save stays disabled until something differs from it. */
    const [savedSnapshot, setSavedSnapshot] = useState("");
    const [testing, setTesting] = useState(false);
    const [saving, setSaving] = useState(false);
    const [testResult, setTestResult] = useState<
        { ok: true } | { ok: false; message: string } | null
    >(null);
    const { toast } = useToast();
    const { user, reloadUser } = useAuth();
    // Microsoft 365 sends from the signed-in user's own mailbox.
    const mailbox = user?.mailbox;
    const mailboxReady = !!mailbox?.connected && mailbox.status !== "reconnect_required" && !!mailbox.email;
    const [disconnecting, setDisconnecting] = useState(false);
    const [connecting, setConnecting] = useState(false);
    console.log(mailboxReady, user)

    // A full-page redirect can't refresh an expired session itself, so renew it first.
    const handleConnect = async () => {
        setConnecting(true);
        const session = await refreshSession().catch(() => null);
        if (!session) {
            setConnecting(false);
            goToLogin();
            return;
        }
        window.location.assign(connectMailboxUrl());
    };

    // Back from Microsoft: ?mailbox=connected or ?ms_error=<code>.
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const connected = params.get("mailbox") === "connected";
        const error = params.get("ms_error");
        if (!connected && !error) return;
        if (connected) {
            void reloadUser();
            toast({ title: "Mailbox connected", description: "Emails will now be sent from your own mailbox.", variant: "success" });
        } else if (error) {
            toast({
                title: "Couldn't connect your mailbox",
                description: MS_ERRORS[error] ?? "Something went wrong with the Microsoft sign-in. Try again.",
                variant: "destructive",
            });
        }
        params.delete("mailbox");
        params.delete("ms_error");
        const query = params.toString();
        window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
    }, [reloadUser, toast]);

    const handleDisconnect = async () => {
        setDisconnecting(true);
        try {
            await backend.delete("/api/auth/microsoft");
            await reloadUser();
            setTestResult(null);
            toast({ title: "Mailbox disconnected", description: "Connect a mailbox again to send with Microsoft 365." });
        } catch (err) {
            toast({ title: "Couldn't disconnect", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
        } finally {
            setDisconnecting(false);
        }
    };

    useEffect(() => {
        let cancelled = false;
        (async () => {
            let stored: Record<string, unknown> = {};
            try {
                stored = JSON.parse(localStorage.getItem(MAIL_CONFIG_STORAGE_KEY) ?? "{}");
            } catch {
                /* ignore */
            }
            const next: MailConfigState = {
                ...defaultConfig,
                ...(stored as Partial<MailConfigState>),
            };
            // A provider that's hidden now (e.g. an older Resend setup) switches to the first offered one,
            // and is saved straight away so Compose / Bulk Send stop using the hidden provider too.
            const switched = !ENABLED_PROVIDERS.includes(next.provider);
            if (switched) next.provider = ENABLED_PROVIDERS[0];
            try {
                const migrated = await migrateStoredKeys(stored);
                if (switched || migrated) {
                    localStorage.setItem(MAIL_CONFIG_STORAGE_KEY, JSON.stringify(toStoredConfig(next)));
                }
                const { data } = await backend.get<KeyStatus>("/api/mail/credentials");
                if (!cancelled) setSavedKeys({ ...NO_KEYS, ...data });
            } catch {
                /* status is shown as "not saved" */
            }
            if (cancelled) return;
            setConfig(toStoredConfig(next));
            setSavedSnapshot(JSON.stringify(toStoredConfig(next)));
            setHydrated(true);
        })();
        return () => {
            cancelled = true;
        };
    }, []);

    const update = <K extends keyof MailConfigState>(key: K, value: MailConfigState[K]) => {
        setConfig((prev) => ({ ...prev, [key]: value }));
        setTestResult(null);
    };

    const updateKey = (provider: KeyProvider, value: string) => {
        setKeyInputs((prev) => ({ ...prev, [provider]: value }));
        setTestResult(null);
    };

    const activeKeyProvider: KeyProvider | null =
        config.provider === "resend" || config.provider === "sendgrid" ? config.provider : null;
    const isDirty =
        JSON.stringify(toStoredConfig(config)) !== savedSnapshot ||
        (activeKeyProvider !== null && keyInputs[activeKeyProvider].trim() !== "");

    const activeProvider = useMemo(
        () => providers.find((p) => p.id === config.provider)!,
        [config.provider]
    );

    const validate = (forSave: boolean): string | null => {
        if (forSave && !config.fromName.trim()) return "Sender name is required.";
        if (config.provider === "graph") {
            if (!mailboxReady) return "Connect your Microsoft 365 mailbox first.";
            return null;
        }
        if (forSave && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(config.fromEmail)) return "Enter a valid sender email.";
        if (activeKeyProvider && !keyInputs[activeKeyProvider].trim() && !savedKeys[activeKeyProvider].saved) {
            return `${activeProvider.name} API key is required.`;
        }
        return null;
    };

    const handleTest = async () => {
        const error = validate(false);
        if (error) {
            toast({ title: "Missing details", description: error, variant: "destructive" });
            return;
        }
        setTesting(true);
        setTestResult(null);
        try {
            const res = await backend.post(
                "/api/mail/test",
                {
                    provider: config.provider,
                    // Nothing typed: the server tests the key it has saved.
                    apiKey: (activeKeyProvider && keyInputs[activeKeyProvider].trim()) || undefined,
                },
                anyStatus
            );
            const data = res.data;
            if (res.status >= 200 && res.status < 300) {
                setTestResult({ ok: true });
                // Microsoft 365 always sends from the organisation's mailbox: show it as the sender.
                if (config.provider === "graph" && typeof data?.senderAddress === "string") {
                    setConfig((prev) => ({ ...prev, fromEmail: data.senderAddress }));
                }
            } else {
                setTestResult({
                    ok: false,
                    message: apiErrorMessage(data, `${activeProvider.name} returned ${res.status}`),
                });
            }
        } catch (err) {
            setTestResult({
                ok: false,
                message: err instanceof Error ? err.message : "Test request failed",
            });
        } finally {
            setTesting(false);
        }
    };

    const handleSave = async () => {
        if (!isDirty) return;
        const error = validate(true);
        if (error) {
            toast({ title: "Missing details", description: error, variant: "destructive" });
            return;
        }
        setSaving(true);
        try {
            const typedKey = activeKeyProvider ? keyInputs[activeKeyProvider].trim() : "";
            if (activeKeyProvider && typedKey) {
                const { data } = await backend.post<KeyStatus>("/api/mail/credentials", {
                    provider: activeKeyProvider,
                    apiKey: typedKey,
                });
                setSavedKeys({ ...NO_KEYS, ...data });
                setKeyInputs((prev) => ({ ...prev, [activeKeyProvider]: "" }));
            }
            // Microsoft 365: the sender is always the user's own mailbox.
            const toSave = config.provider === "graph" ? { ...config, fromEmail: mailbox?.email ?? "" } : config;
            const snapshot = JSON.stringify(toStoredConfig(toSave));
            localStorage.setItem(MAIL_CONFIG_STORAGE_KEY, snapshot);
            setSavedSnapshot(snapshot);
            toast({
                title: "Configuration saved",
                description: `${activeProvider.name} is now your active mail provider.`,
                variant: "success",
            });
        } catch (err) {
            toast({ title: "Couldn't save", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
        } finally {
            setSaving(false);
        }
    };

    if (!hydrated) {
        return <div className="h-96 rounded-xl bg-muted/40 animate-pulse" />;
    }

    return (
        <div className="space-y-7">
            {/* Header */}
            <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <Send className="h-5 w-5" />
                </div>
                <div>
                    <h3 className="text-base font-semibold">Mail Provider</h3>
                    <p className="text-body-sm text-muted-foreground">
                        Choose how Sendora sends outgoing email. API keys are stored securely on the server,
                        not in your browser.
                    </p>
                </div>
            </div>

            {/* Provider picker */}
            <div
                className={cn(
                    "grid gap-3",
                    visibleProviders.length === 1 ? "grid-cols-1 sm:max-w-sm" : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
                )}
            >
                {visibleProviders.map((p) => {
                    const Icon = p.icon;
                    const selected = config.provider === p.id;
                    return (
                        <button
                            key={p.id}
                            type="button"
                            onClick={() => update("provider", p.id)}
                            disabled={p.comingSoon}
                            aria-pressed={selected}
                            className={cn(
                                "relative text-left rounded-xl border-2 p-4 transition-all",
                                p.comingSoon ? "cursor-not-allowed opacity-60" : "hover:border-primary/40",
                                selected
                                    ? "border-primary bg-primary/[0.04] shadow-[0_0_0_4px_rgba(59,130,246,0.06)]"
                                    : "border-border bg-card"
                            )}
                        >
                            <div className="flex items-start justify-between mb-3">
                                <div className={cn("w-9 h-9 rounded-lg flex items-center justify-center text-white", p.accent)}>
                                    <Icon className="w-4 h-4" />
                                </div>
                                {p.comingSoon && (
                                    <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
                                        Coming soon
                                    </span>
                                )}
                                {selected && (
                                    <motion.div
                                        initial={{ scale: 0 }}
                                        animate={{ scale: 1 }}
                                        className="w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center"
                                    >
                                        <Check className="w-3 h-3" strokeWidth={3} />
                                    </motion.div>
                                )}
                            </div>
                            <p className="text-sm font-semibold">{p.name}</p>
                            <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                                {p.description}
                            </p>
                        </button>
                    );
                })}
            </div>

            {/* Provider-specific config */}
            <AnimatePresence mode="wait">
                <motion.div
                    key={config.provider}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5"
                >
                    {/* Sender identity (common) */}
                    <div>
                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
                            Sender identity
                        </p>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <div className="space-y-1.5">
                                <Label htmlFor="fromName">Sender Name</Label>
                                <Input
                                    id="fromName"
                                    placeholder="Alex Johnson"
                                    value={config.fromName}
                                    onChange={(e) => update("fromName", e.target.value)}
                                />
                            </div>
                            <div className="space-y-1.5">
                                <Label htmlFor="fromEmail">Sender Email</Label>
                                <Input
                                    id="fromEmail"
                                    type="email"
                                    placeholder={config.provider === "graph" ? "Connect your mailbox below" : "alex@yourcompany.com"}
                                    value={config.provider === "graph" ? (mailboxReady ? mailbox!.email! : "") : config.fromEmail}
                                    onChange={(e) => update("fromEmail", e.target.value)}
                                    readOnly={config.provider === "graph"}
                                    className={cn(config.provider === "graph" && "bg-muted/50")}
                                />
                            </div>
                        </div>
                        {config.provider === "resend" && (
                            <p className="text-[11px] text-muted-foreground mt-2">
                                Tip: Resend requires a verified domain. Use{" "}
                                <span className="font-mono">onboarding@resend.dev</span> while testing.
                            </p>
                        )}
                        {config.provider === "graph" && (
                            <p className="text-[11px] text-muted-foreground mt-2">
                                Microsoft 365 sends from your own mailbox (the account you connect below), so the
                                sender email can&apos;t be changed here.
                            </p>
                        )}
                    </div>

                    {/* Credentials */}
                    <div>
                        <div className="flex items-center justify-between mb-3">
                            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                                {activeProvider.name} credentials
                            </p>
                            {activeProvider.docsUrl && (
                                <a
                                    href={activeProvider.docsUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs text-primary hover:underline"
                                >
                                    Get an API key →
                                </a>
                            )}
                        </div>

                        {config.provider === "resend" && (
                            <FieldRow label="API Key" icon={KeyRound} hint="Starts with re_">
                                <Input
                                    type="password"
                                    placeholder={savedKeys.resend.saved ? `Saved key ending ${savedKeys.resend.hint} (type to replace)` : "re_xxxxxxxxxxxxxxxxxxxxxxxxxxxx"}
                                    value={keyInputs.resend}
                                    onChange={(e) => updateKey("resend", e.target.value)}
                                    autoComplete="off"
                                />
                            </FieldRow>
                        )}

                        {config.provider === "sendgrid" && (
                            <FieldRow label="API Key" icon={KeyRound} hint="Starts with SG.">
                                <Input
                                    type="password"
                                    placeholder={savedKeys.sendgrid.saved ? `Saved key ending ${savedKeys.sendgrid.hint} (type to replace)` : "SG.xxxxxxxxxxxxxxxxxxxxxxxxxxxx"}
                                    value={keyInputs.sendgrid}
                                    onChange={(e) => updateKey("sendgrid", e.target.value)}
                                    autoComplete="off"
                                />
                            </FieldRow>
                        )}

                        {config.provider === "graph" && (
                            <div className="rounded-md border border-border bg-muted/40 px-4 py-3 text-xs text-muted-foreground space-y-3">
                                {mailboxReady ? (
                                    <p className="flex items-center gap-2 text-sm text-foreground">
                                        <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                                        <span>
                                            Sending from <span className="font-medium">{mailbox!.email}</span>
                                        </span>
                                    </p>
                                ) : mailbox?.status === "reconnect_required" ? (
                                    <p className="flex items-center gap-2 text-sm text-destructive">
                                        <AlertCircle className="h-4 w-4 shrink-0" />
                                        Your Microsoft 365 connection has expired. Reconnect to keep sending.
                                    </p>
                                ) : (
                                    <p>
                                        Connect your Microsoft 365 mailbox to send. Emails go out from your own address,
                                        and Sendora can&apos;t send from anyone else&apos;s.
                                    </p>
                                )}
                                <div className="flex flex-wrap gap-2">
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant={mailboxReady ? "outline" : "default"}
                                        onClick={handleConnect}
                                        disabled={connecting}
                                    >
                                        {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
                                        {mailboxReady ? "Use a different account" : mailbox?.connected ? "Reconnect mailbox" : "Connect mailbox"}
                                    </Button>
                                    {mailbox?.connected && (
                                        <Button type="button" size="sm" variant="ghost" onClick={handleDisconnect} disabled={disconnecting}>
                                            {disconnecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Unlink className="h-4 w-4" />}
                                            Disconnect
                                        </Button>
                                    )}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Test result banner */}
                    {testResult && (
                        <motion.div
                            initial={{ opacity: 0, y: -4 }}
                            animate={{ opacity: 1, y: 0 }}
                            className={cn(
                                "flex items-center gap-2 px-4 py-3 rounded-md text-sm",
                                testResult.ok
                                    ? "bg-success/10 text-success border border-success/20"
                                    : "bg-destructive/10 text-destructive border border-destructive/20"
                            )}
                        >
                            {testResult.ok ? (
                                <CheckCircle2 className="h-4 w-4" />
                            ) : (
                                <AlertCircle className="h-4 w-4" />
                            )}
                            {testResult.ok
                                ? `${activeProvider.name} credentials look good.`
                                : testResult.message}
                        </motion.div>
                    )}

                    {/* Actions */}
                    <div className="flex items-center justify-between pt-2 border-t border-border">
                        <Button type="button" variant="outline" onClick={handleTest} disabled={testing || saving}>
                            {testing ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Testing…
                                </>
                            ) : (
                                <>Test Connection</>
                            )}
                        </Button>
                        <Button type="button" onClick={handleSave} disabled={saving || testing || !isDirty}>
                            {saving ? (
                                <>
                                    <Loader2 className="w-4 h-4 animate-spin" />
                                    Saving…
                                </>
                            ) : (
                                <>Save Configuration</>
                            )}
                        </Button>
                    </div>
                </motion.div>
            </AnimatePresence>
        </div>
    );
}

// ─── Local helper ──────────────────────────────────────────────────────────

function FieldRow({
    label,
    icon: Icon,
    hint,
    children,
}: {
    label: string;
    icon?: typeof Mail;
    hint?: string;
    children: React.ReactNode;
}) {
    return (
        <div className="space-y-1.5">
            <div className="flex items-center justify-between">
                <Label className="flex items-center gap-1.5">
                    {Icon && <Icon className="w-3.5 h-3.5 text-muted-foreground" />}
                    {label}
                </Label>
                {hint && <span className="text-[11px] text-muted-foreground font-mono">{hint}</span>}
            </div>
            {children}
        </div>
    );
}
