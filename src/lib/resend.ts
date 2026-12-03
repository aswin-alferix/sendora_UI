import { backend } from "@/lib/axios";

/** Same key compose/page.tsx reads a template from. */
const PENDING_KEY = "pending_compose_template";

/**
 * Opens Compose with a logged email's recipients, subject and body, so a
 * failed email can be sent again as it was.
 */
export async function resendUrl(id: string): Promise<string> {
    const { data } = await backend.get<{ to: string[]; subject: string; body?: string }>(`/api/emails/${encodeURIComponent(id)}`);
    sessionStorage.setItem(PENDING_KEY, JSON.stringify({ subject: data.subject ?? "", body: data.body ?? "" }));
    return `/compose?to=${encodeURIComponent((data.to ?? []).join(","))}`;
}
