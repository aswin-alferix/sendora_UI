"use client";

import { useEffect, useSyncExternalStore } from "react";

/**
 * The signed-in user's Microsoft 365 profile photo.
 *
 * Read in the browser with the MSAL token from sign-in (the `User.Read` scope it
 * already asks for), so no API change is needed. The picture is cached as a small
 * data URL per user, so every tab and the top bar show it straight away; it is
 * re-checked once a day, or when the user asks to refresh it.
 */

const CACHE_PREFIX = "sendora_ms_photo:";
const CHANGE_EVENT = "sendora-ms-photo";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface CachedPhoto {
    /** data:image/... URL, or "" when the account has no photo. */
    url: string;
    at: number;
}

function readCache(userId: string): CachedPhoto | null {
    try {
        const raw = localStorage.getItem(CACHE_PREFIX + userId);
        return raw ? (JSON.parse(raw) as CachedPhoto) : null;
    } catch {
        return null;
    }
}

function writeCache(userId: string, url: string) {
    try {
        localStorage.setItem(CACHE_PREFIX + userId, JSON.stringify({ url, at: Date.now() } satisfies CachedPhoto));
    } catch {
        /* storage full or blocked: the photo just isn't cached */
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
}

function blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(blob);
    });
}

/** Microsoft Graph access token for User.Read, without any pop-up. Null if none is available. */
async function graphToken(email: string): Promise<string | null> {
    const msal = await import("@/lib/msal/config");
    if (!msal.isMsalConfigured) return null;
    await msal.msalInstance.initialize();
    const scopes = ["User.Read"];
    const accounts = msal.msalInstance.getAllAccounts();
    const account = accounts.find((a) => a.username?.toLowerCase() === email.toLowerCase()) ?? accounts[0];
    // MSAL keeps its sign-in per tab (sessionStorage). Tabs without it rely on the cached photo;
    // a hidden sign-in (ssoSilent) would need an extra redirect page registered in Entra.
    if (!account) return null;
    try {
        return (await msal.msalInstance.acquireTokenSilent({ scopes, account })).accessToken;
    } catch {
        return null;
    }
}

/** "updated": photo saved · "none": the account has no photo · "unavailable": couldn't reach Microsoft from this tab. */
export type PhotoRefreshResult = "updated" | "none" | "unavailable" | "cached";

const inFlight = new Map<string, Promise<PhotoRefreshResult>>();

/**
 * Fetches the photo from Microsoft Graph and caches it. `force` skips the
 * once-a-day check (for "Refresh photo"). Resolves whether or not a photo exists.
 */
export function refreshMicrosoftPhoto(userId: string, email: string, force = false): Promise<PhotoRefreshResult> {
    const cached = readCache(userId);
    if (!force && cached && Date.now() - cached.at < MAX_AGE_MS) return Promise.resolve("cached");
    const running = inFlight.get(userId);
    if (running) return running;

    const job = (async (): Promise<PhotoRefreshResult> => {
        const token = await graphToken(email);
        if (!token) return "unavailable"; // keep whatever is cached; initials show otherwise
        const get = (path: string) => fetch(`https://graph.microsoft.com/v1.0/me/${path}`, { headers: { Authorization: `Bearer ${token}` } });
        // A small size keeps the cache light; fall back to the original if that size wasn't generated.
        let res = await get("photos/240x240/$value");
        if (res.status === 404) res = await get("photo/$value");
        if (res.status === 404) {
            writeCache(userId, ""); // account has no photo
            return "none";
        }
        if (!res.ok) return "unavailable";
        writeCache(userId, await blobToDataUrl(await res.blob()));
        return "updated";
    })()
        .catch((): PhotoRefreshResult => "unavailable") // network / Graph error: initials stay
        .finally(() => inFlight.delete(userId));
    inFlight.set(userId, job);
    return job;
}

function subscribe(onChange: () => void) {
    window.addEventListener(CHANGE_EVENT, onChange);
    window.addEventListener("storage", onChange); // other tabs
    return () => {
        window.removeEventListener(CHANGE_EVENT, onChange);
        window.removeEventListener("storage", onChange);
    };
}

/** Photo URL for the signed-in user, or null (show initials). Loads it in the background. */
export function useMicrosoftPhoto(user: { id: string; email: string } | null | undefined): string | null {
    const url = useSyncExternalStore(
        subscribe,
        () => (user ? readCache(user.id)?.url || null : null),
        () => null
    );
    const id = user?.id;
    const email = user?.email;
    useEffect(() => {
        if (id && email) void refreshMicrosoftPhoto(id, email);
    }, [id, email]);
    return url;
}
