"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Mail, RotateCw } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { backend } from "@/lib/axios";
import { resendUrl } from "@/lib/resend";
import {
    EMAIL_STATUS,
    ERROR_TYPE_LABELS,
    normalizeStatus,
    statusHint,
    STATUS_REFRESH_MS,
    type DeliveryEvent,
    type RecipientStatus,
} from "@/lib/email-status";
import { useAutoRefresh } from "@/hooks/use-auto-refresh";

interface EmailDetail {
    id: string;
    status: string;
    provider: string;
    fromName?: string;
    fromEmail: string;
    to: string[];
    cc?: string[];
    bcc?: string[];
    subject: string;
    body?: string;
    bodyPreview?: string;
    createdAt: string;
    sentAt?: string;
    scheduledAt?: string;
    /** Why it failed / bounced (provider's reason). */
    error?: string;
    /** Machine-readable kind: hard_bounce, blocked, expired, deferred… */
    errorType?: string;
    /** When the status last changed (webhook or sync). */
    statusUpdatedAt?: string;
    /** Per-recipient outcome; only when the provider reports per address. */
    recipients?: RecipientStatus[];
    /** Delivery timeline from the provider, oldest first. */
    events?: DeliveryEvent[];
}

const EVENT_LABELS: Record<DeliveryEvent["type"], string> = {
    ...Object.fromEntries(Object.entries(EMAIL_STATUS).map(([k, v]) => [k, v.label])),
    opened: "Opened",
    clicked: "Link clicked",
    suppressed: "Suppressed (address on the provider's block list)",
} as Record<DeliveryEvent["type"], string>;

const PROVIDERS: Record<string, string> = {
    graph: "Microsoft 365",
    resend: "Resend",
    sendgrid: "SendGrid",
    ses: "AWS SES",
};

const formatDate = (iso?: string) =>
    iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "—";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="grid grid-cols-[96px_1fr] gap-3 py-2 text-sm">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 break-words text-foreground">{children}</dd>
        </div>
    );
}

async function fetchEmail(id: string): Promise<EmailDetail> {
    const { data } = await backend.get<EmailDetail>(`/api/emails/${encodeURIComponent(id)}`);
    return data;
}

export default function SentEmailPage() {
    const params = useParams<{ id: string }>();
    const id = params?.id ?? "";
    const router = useRouter();
    const { toast } = useToast();
    const [email, setEmail] = useState<EmailDetail | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [resending, setResending] = useState(false);

    useEffect(() => {
        if (!id) return;
        let cancelled = false;
        fetchEmail(id)
            .then((data) => !cancelled && setEmail(data))
            .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load this email"));
        return () => {
            cancelled = true;
        };
    }, [id]);

    // Bounce / delay reports arrive minutes (or hours) later; there's no push, so re-check quietly.
    useAutoRefresh(
        () => {
            fetchEmail(id).then(setEmail).catch(() => {
                /* keep what's on screen */
            });
        },
        STATUS_REFRESH_MS,
        !!id && !error
    );

    const handleResend = async () => {
        setResending(true);
        try {
            router.push(await resendUrl(id));
        } catch (err) {
            toast({ title: "Couldn't open Compose", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
            setResending(false);
        }
    };

    const statusKey = normalizeStatus(email?.status);
    const status = email ? EMAIL_STATUS[statusKey] : null;
    const failed = status?.group === "failed";
    const when = statusKey === "scheduled" ? email?.scheduledAt : (email?.sentAt ?? email?.createdAt);
    // Per-recipient rows are worth showing when there's more than one, or one of them went wrong.
    const recipients = email?.recipients ?? [];
    const showRecipients = recipients.length > 1 || recipients.some((r) => EMAIL_STATUS[normalizeStatus(r.status)].group === "failed");
    // The API only records what came back later, so the first row is the send itself.
    const isGraph = email?.provider === "graph";
    const sentAtIso = email?.sentAt ?? (statusKey !== "scheduled" && statusKey !== "failed" ? email?.createdAt : undefined);
    const apiEvents = email?.events ?? [];
    const timeline: DeliveryEvent[] =
        sentAtIso && !apiEvents.some((e) => e.type === "sent")
            ? [
                  {
                      type: "sent",
                      at: sentAtIso,
                      detail: isGraph
                          ? "Accepted by Microsoft 365. It doesn't confirm delivery; a bounce would appear here within a few minutes."
                          : "Accepted by the mail provider.",
                  },
                  ...apiEvents,
              ]
            : apiEvents;
    const errorTypeLabel = email?.errorType ? ERROR_TYPE_LABELS[email.errorType] : undefined;

    return (
        <div className="px-4 py-6 md:px-8">
            <PageHeader
                icon={Mail}
                title={email?.subject || (error ? "Email not found" : "Email details")}
                action={
                    <>
                        <Button variant="outline" className="h-9 rounded-lg" asChild>
                            <Link href="/sent">
                                <ArrowLeft className="h-4 w-4" />
                                Back to Sent
                            </Link>
                        </Button>
                        {failed && (
                            <Button className="h-9 rounded-lg" onClick={handleResend} disabled={resending}>
                                <RotateCw className="h-4 w-4" />
                                Resend
                            </Button>
                        )}
                    </>
                }
            />

            {error ? (
                <div className="rounded-2xl border border-border bg-card p-8 text-center text-sm text-muted-foreground shadow-card">
                    {error}
                </div>
            ) : !email ? (
                <div className="space-y-3">
                    <Skeleton className="h-40 w-full rounded-2xl" />
                    <Skeleton className="h-80 w-full rounded-2xl" />
                </div>
            ) : (
                <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
                    <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-card">
                        <h2 className="border-b border-border px-5 py-3 text-sm font-semibold">Message</h2>
                        {email.body ? (
                            // No scripts run in the frame; images from /api/files load with the user's session.
                            <iframe
                                title="Email body"
                                sandbox="allow-same-origin allow-popups"
                                srcDoc={`<base target="_blank"><style>body{font-family:system-ui,sans-serif;font-size:14px;margin:20px;color:#111}img{max-width:100%;height:auto}</style>${email.body}`}
                                className="h-[560px] w-full bg-white"
                            />
                        ) : (
                            <p className="p-5 text-sm text-muted-foreground">{email.bodyPreview || "No message body was saved."}</p>
                        )}
                    </section>

                    <aside className="h-fit rounded-2xl border border-border bg-card p-5 shadow-card">
                        <div className="mb-3 flex items-center justify-between gap-2">
                            <h2 className="text-sm font-semibold">Details</h2>
                            {status && <StatusBadge tone={status.tone}>{status.label}</StatusBadge>}
                        </div>
                        {status && status.tone !== "success" && statusKey !== "scheduled" && (
                            <div
                                className={
                                    failed
                                        ? "mb-3 flex gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive"
                                        : "mb-3 flex gap-2 rounded-lg bg-warning/10 p-3 text-sm text-warning"
                                }
                                role={failed ? "alert" : "status"}
                            >
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <div className="min-w-0">
                                    <p className="font-medium">{errorTypeLabel ?? statusHint(statusKey, email.provider)}</p>
                                    {email.error && <p className="mt-0.5 break-words opacity-90">{email.error}</p>}
                                </div>
                            </div>
                        )}
                        <dl className="divide-y divide-border">
                            <Field label="From">{email.fromName ? `${email.fromName} <${email.fromEmail}>` : email.fromEmail}</Field>
                            <Field label="To">{email.to.join(", ")}</Field>
                            {!!email.cc?.length && <Field label="Cc">{email.cc.join(", ")}</Field>}
                            {!!email.bcc?.length && <Field label="Bcc">{email.bcc.join(", ")}</Field>}
                            <Field label={statusKey === "scheduled" ? "Scheduled" : failed ? "Tried" : "Sent"}>
                                {formatDate(when)}
                            </Field>
                            {email.statusUpdatedAt && <Field label="Updated">{formatDate(email.statusUpdatedAt)}</Field>}
                            <Field label="Sent with">{PROVIDERS[email.provider] ?? email.provider}</Field>
                        </dl>

                        {showRecipients && (
                            <div className="mt-4 border-t border-border pt-4">
                                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Recipients</h3>
                                <ul className="space-y-2">
                                    {recipients.map((r) => {
                                        const meta = EMAIL_STATUS[normalizeStatus(r.status)];
                                        return (
                                            <li key={r.email} className="text-sm">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="min-w-0 truncate" title={r.email}>{r.email}</span>
                                                    <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                                                </div>
                                                {r.error && <p className="mt-0.5 break-words text-xs text-muted-foreground">{r.error}</p>}
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        )}

                        {timeline.length > 0 && (
                            <div className="mt-4 border-t border-border pt-4">
                                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Delivery timeline</h3>
                                <ol className="relative space-y-3 border-l border-border pl-4">
                                    {timeline.map((ev, i) => (
                                        <li key={`${ev.type}-${ev.at}-${i}`} className="text-sm">
                                            <span className="absolute -left-[4.5px] mt-1.5 h-2 w-2 rounded-full bg-border" />
                                            <p className="font-medium text-foreground">
                                                {EVENT_LABELS[ev.type] ?? ev.type}
                                                {ev.recipient && <span className="font-normal text-muted-foreground"> · {ev.recipient}</span>}
                                            </p>
                                            <p className="text-xs text-muted-foreground">{formatDate(ev.at)}</p>
                                            {ev.detail && <p className="mt-0.5 break-words text-xs text-muted-foreground">{ev.detail}</p>}
                                        </li>
                                    ))}
                                </ol>
                            </div>
                        )}
                    </aside>
                </div>
            )}
        </div>
    );
}
