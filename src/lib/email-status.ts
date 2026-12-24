import type { StatusTone } from "@/components/shared/StatusBadge";

/**
 * Every state an email can be in. "sent" only means the provider accepted it;
 * what happened next (delivered, bounced…) arrives later from the provider's
 * webhook. See docs/backend/email-delivery-status.md.
 */
export type EmailStatus = "scheduled" | "sent" | "delivered" | "delayed" | "complained" | "bounced" | "failed";

/** The three buckets the dashboard, filters and History count by. */
export type StatusGroup = "sent" | "scheduled" | "failed";

export const EMAIL_STATUS: Record<EmailStatus, { label: string; tone: StatusTone; group: StatusGroup; hint: string }> = {
    scheduled: { label: "Scheduled", tone: "warning", group: "scheduled", hint: "Waiting for its send time." },
    sent: { label: "Sent", tone: "success", group: "sent", hint: "Accepted by your mail provider. Waiting for delivery." },
    delivered: { label: "Delivered", tone: "success", group: "sent", hint: "The recipient's mail server accepted it." },
    delayed: { label: "Delayed", tone: "warning", group: "sent", hint: "Temporary problem. The provider keeps retrying." },
    complained: { label: "Marked spam", tone: "warning", group: "sent", hint: "Delivered, but the recipient marked it as spam." },
    bounced: { label: "Bounced", tone: "destructive", group: "failed", hint: "The recipient's mail server rejected it." },
    failed: { label: "Failed", tone: "destructive", group: "failed", hint: "It couldn't be sent." },
};

/** Unknown values (older API, new provider states) fall back to "sent" so nothing breaks. */
export function normalizeStatus(raw: string | undefined | null): EmailStatus {
    return raw && raw in EMAIL_STATUS ? (raw as EmailStatus) : "sent";
}

export const statusGroup = (raw: string | undefined | null): StatusGroup => EMAIL_STATUS[normalizeStatus(raw)].group;

/** One step in an email's delivery story, newest last. */
export interface DeliveryEvent {
    type: EmailStatus | "opened" | "clicked" | "suppressed";
    at: string;
    recipient?: string;
    detail?: string;
}

/** Per-recipient outcome, for emails sent to several addresses at once. */
export interface RecipientStatus {
    email: string;
    status: EmailStatus;
    error?: string;
    updatedAt?: string;
}

/** Short label for the API's `errorType` (unknown values get no label; `error` stays the main text). */
export const ERROR_TYPE_LABELS: Record<string, string> = {
    hard_bounce: "Address doesn't exist",
    blocked: "Blocked by the recipient's server",
    expired: "Gave up after retrying",
    deferred: "Temporary problem, still retrying",
    bounce: "Rejected",
    soft_bounce: "Temporary rejection",
    suppressed: "On the provider's block list",
    quota: "Sending limit reached",
    dropped: "Dropped by the provider",
    canceled: "Canceled",
};

/**
 * Hover text for a status. Microsoft 365 never confirms delivery, so its
 * "Sent" must not read as "not delivered yet".
 */
export function statusHint(status: EmailStatus, provider?: string): string {
    if (provider === "graph" && status === "sent") {
        return "Accepted by Microsoft 365. Microsoft 365 doesn't confirm delivery; if the email bounces, it will show here within a few minutes.";
    }
    return EMAIL_STATUS[status].hint;
}

/** How often open Sent pages re-check delivery status (no push channel exists). */
export const STATUS_REFRESH_MS = 60_000;

