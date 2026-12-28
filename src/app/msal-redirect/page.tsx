"use client";

import { useEffect } from "react";

/**
 * Microsoft returns pop-up and silent sign-ins here (MSAL_BRIDGE_PATH). This
 * hands the result to the Sendora tab that asked for it; the pop-up then closes.
 */
export default function MsalRedirectPage() {
    useEffect(() => {
        import("@azure/msal-browser/redirect-bridge")
            .then((m) => m.broadcastResponseToMainFrame())
            .catch(() => {
                /* opened directly, or the response was already handled */
            });
    }, []);
    return null;
}
