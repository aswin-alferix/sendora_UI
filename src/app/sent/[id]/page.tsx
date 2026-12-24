"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { AlertCircle, ArrowLeft, Mail, RotateCw } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge, type StatusTone } from "@/components/shared/StatusBadge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { backend } from "@/lib/axios";
import { resendUrl } from "@/lib/resend";

interface EmailDetail {
    id: string;
    status: "sent" | "scheduled" | "failed";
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
    error?: string;
}

const STATUS: Record<EmailDetail["status"], { label: string; tone: StatusTone }> = {
    sent: { label: "Sent", tone: "success" },
    scheduled: { label: "Scheduled", tone: "warning" },
    failed: { label: "Failed", tone: "destructive" },
};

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
        backend
            .get<EmailDetail>(`/api/emails/${encodeURIComponent(id)}`)
            .then(({ data }) => !cancelled && setEmail(data))
            .catch((err) => !cancelled && setError(err instanceof Error ? err.message : "Couldn't load this email"));
        return () => {
            cancelled = true;
        };
    }, [id]);

    const handleResend = async () => {
        setResending(true);
        try {
            router.push(await resendUrl(id));
        } catch (err) {
            toast({ title: "Couldn't open Compose", description: err instanceof Error ? err.message : String(err), variant: "destructive" });
            setResending(false);
        }
    };

    const status = email ? STATUS[email.status] : null;
    const when = email?.status === "scheduled" ? email.scheduledAt : (email?.sentAt ?? email?.createdAt);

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
                        {email?.status === "failed" && (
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
                        {email.status === "failed" && email.error && (
                            <div className="mb-3 flex gap-2 rounded-lg bg-destructive/10 p-3 text-sm text-destructive" role="alert">
                                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                                <span className="break-words">{email.error}</span>
                            </div>
                        )}
                        <dl className="divide-y divide-border">
                            <Field label="From">{email.fromName ? `${email.fromName} <${email.fromEmail}>` : email.fromEmail}</Field>
                            <Field label="To">{email.to.join(", ")}</Field>
                            {!!email.cc?.length && <Field label="Cc">{email.cc.join(", ")}</Field>}
                            {!!email.bcc?.length && <Field label="Bcc">{email.bcc.join(", ")}</Field>}
                            <Field label={email.status === "scheduled" ? "Scheduled" : email.status === "failed" ? "Tried" : "Sent"}>
                                {formatDate(when)}
                            </Field>
                            <Field label="Sent with">{PROVIDERS[email.provider] ?? email.provider}</Field>
                        </dl>
                    </aside>
                </div>
            )}
        </div>
    );
}
