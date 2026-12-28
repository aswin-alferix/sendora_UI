import {
    BrowserAuthError,
    InteractionRequiredAuthError,
    type AccountInfo,
    type PublicClientApplication,
} from "@azure/msal-browser";

/**
 * Microsoft 365 sending (SPA model): the browser gets a short-lived Graph token
 * with Mail.Send from MSAL and sends it with each request in this header. The
 * API checks the token belongs to the signed-in user, uses it once for
 * /me/sendMail and never stores it, so no client secret is needed.
 */
export const GRAPH_TOKEN_HEADER = "X-Graph-Token";

/** User.Read lets the API confirm whose mailbox the token is for. */
const MAIL_SCOPES = ["User.Read", "Mail.Send"];

/**
 * Popups and silent iframes return to this page, which hands the result back
 * to the app. Register it in Entra under Single-page application.
 */
export const MSAL_BRIDGE_PATH = "/msal-redirect";

/** After a silent attempt fails, the next click goes straight to the popup (keeps it inside the click). */
let needsPrompt = false;

function bridgeUri() {
    return `${window.location.origin}${MSAL_BRIDGE_PATH}`;
}

function pickAccount(msal: PublicClientApplication, email?: string): AccountInfo | undefined {
    const accounts = msal.getAllAccounts();
    const wanted = email?.toLowerCase();
    return accounts.find((a) => a.username.toLowerCase() === wanted) ?? accounts[0];
}

async function loadMsal() {
    const msal = await import("@/lib/msal/config");
    if (!msal.isMsalConfigured) {
        throw new Error("Microsoft 365 sign-in isn't set up in this app (NEXT_PUBLIC_MSAL_CLIENT_ID).");
    }
    await msal.msalInstance.initialize();
    return msal.msalInstance;
}

/**
 * A Graph token for sending from the user's own mailbox. Silent when possible;
 * otherwise a Microsoft pop-up (first send, a new tab, or after the sign-in expires).
 * `forcePrompt` skips the cache, e.g. after the API said the token was rejected.
 */
export async function getMailSendToken(email?: string, forcePrompt = false): Promise<string> {
    const msal = await loadMsal();
    const account = pickAccount(msal, email);

    if (!forcePrompt && !needsPrompt) {
        try {
            if (account) {
                return (await msal.acquireTokenSilent({ scopes: MAIL_SCOPES, account, redirectUri: bridgeUri() }))
                    .accessToken;
            }
            if (email) {
                return (await msal.ssoSilent({ scopes: MAIL_SCOPES, loginHint: email, redirectUri: bridgeUri() }))
                    .accessToken;
            }
        } catch (err) {
            if (!(err instanceof InteractionRequiredAuthError) && !(err instanceof BrowserAuthError)) throw err;
        }
        needsPrompt = true;
    }

    try {
        const result = await msal.acquireTokenPopup({
            scopes: MAIL_SCOPES,
            account,
            loginHint: account ? undefined : email,
            redirectUri: bridgeUri(),
        });
        needsPrompt = false;
        return result.accessToken;
    } catch (err) {
        if (err instanceof BrowserAuthError) {
            if (err.errorCode === "user_cancelled") {
                throw new Error("Microsoft sign-in was closed. Send again and finish the Microsoft prompt.");
            }
            if (err.errorCode === "popup_window_error" || err.errorCode === "empty_window_error") {
                throw new Error("Your browser blocked the Microsoft pop-up. Allow pop-ups for this site and send again.");
            }
        }
        if (err instanceof InteractionRequiredAuthError || err instanceof BrowserAuthError) {
            throw new Error(`Microsoft didn't allow sending from your mailbox (${err.errorCode}).`);
        }
        throw err;
    }
}

/** The API rejected the token (expired or revoked): the next send asks Microsoft again in a pop-up. */
export function mailTokenRejected() {
    needsPrompt = true;
}

/** Request headers for a Microsoft 365 send or test. */
export async function mailSendHeaders(email?: string, forcePrompt = false): Promise<Record<string, string>> {
    return { [GRAPH_TOKEN_HEADER]: await getMailSendToken(email, forcePrompt) };
}
