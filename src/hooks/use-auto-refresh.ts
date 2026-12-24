import { useEffect, useRef } from "react";

/**
 * Calls `refresh` every `intervalMs` while the tab is visible, and again when
 * the window regains focus. For data that changes on the server with no push
 * channel (e.g. an email turning from Sent to Bounced a few minutes later).
 */
export function useAutoRefresh(refresh: () => void, intervalMs: number, enabled = true) {
    const latest = useRef(refresh);
    useEffect(() => {
        latest.current = refresh;
    });

    useEffect(() => {
        if (!enabled) return;
        let last = Date.now();
        const run = () => {
            if (document.visibilityState !== "visible") return;
            // Focus and visibility events often fire together: one refresh is enough.
            if (Date.now() - last < 2_000) return;
            last = Date.now();
            latest.current();
        };
        const id = window.setInterval(run, intervalMs);
        window.addEventListener("focus", run);
        document.addEventListener("visibilitychange", run);
        return () => {
            window.clearInterval(id);
            window.removeEventListener("focus", run);
            document.removeEventListener("visibilitychange", run);
        };
    }, [intervalMs, enabled]);
}
