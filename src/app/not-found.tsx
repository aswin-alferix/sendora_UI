import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
    return (
        <div className="flex min-h-[calc(100dvh-4rem)] flex-col items-center justify-center gap-4 px-4 text-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
                <FileQuestion className="h-7 w-7" aria-hidden="true" />
            </span>
            <div>
                <h1 className="text-xl font-bold tracking-tight">Page not found</h1>
                <p className="mt-1 text-sm text-muted-foreground">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
            </div>
            <Button asChild className="rounded-lg">
                <Link href="/">Go to dashboard</Link>
            </Button>
        </div>
    );
}
