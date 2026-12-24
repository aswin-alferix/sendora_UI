"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { RefreshCw, ServerCrash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { API_REACHABLE_EVENT, API_UNREACHABLE_EVENT } from "@/lib/axios";

/**
 * One banner for the whole app when the Sendora API can't be reached, instead of
 * every page failing on its own. Hides itself as soon as a request succeeds.
 */
export function ApiStatusBanner() {
    const [down, setDown] = useState(false);

    useEffect(() => {
        const onDown = () => setDown(true);
        const onUp = () => setDown(false);
        window.addEventListener(API_UNREACHABLE_EVENT, onDown);
        window.addEventListener(API_REACHABLE_EVENT, onUp);
        return () => {
            window.removeEventListener(API_UNREACHABLE_EVENT, onDown);
            window.removeEventListener(API_REACHABLE_EVENT, onUp);
        };
    }, []);

    return (
        <AnimatePresence>
            {down && (
                <motion.div
                    role="alert"
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    className="mx-4 mt-4 flex flex-col gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm sm:flex-row sm:items-center md:mx-8"
                >
                    <ServerCrash className="hidden h-5 w-5 shrink-0 text-destructive sm:block" />
                    <div className="min-w-0 flex-1">
                        <p className="font-semibold text-destructive">Can&apos;t reach the Sendora API</p>
                        <p className="text-muted-foreground">
                            Your data can&apos;t load right now. Make sure the API is running, then retry.
                        </p>
                    </div>
                    <Button
                        variant="outline"
                        className="h-9 shrink-0 self-start rounded-lg bg-card sm:self-auto"
                        onClick={() => window.location.reload()}
                    >
                        <RefreshCw className="h-4 w-4" />
                        Retry
                    </Button>
                </motion.div>
            )}
        </AnimatePresence>
    );
}
