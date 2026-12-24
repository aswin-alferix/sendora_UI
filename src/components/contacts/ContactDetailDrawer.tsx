"use client";

import { useRouter } from "next/navigation";
import { Mail, Building2, UserCircle, Tags, BarChart2, Edit2 } from "lucide-react";
import { GroupTag, PersonAvatar, RoleTag } from "@/components/shared/Identity";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import {
    Sheet,
    SheetContent,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";

interface Contact {
    id: string;
    name: string;
    email: string;
    company: string;
    role: string;
    groups: string[];
    totalEmails: number;
}

interface ContactDetailDrawerProps {
    contact: Contact | null;
    onClose: () => void;
    onEdit: (contact: Contact) => void;
}


export function ContactDetailDrawer({ contact, onClose, onEdit }: ContactDetailDrawerProps) {
    const router = useRouter();

    if (!contact) return null;

    const handleEmailContact = () => {
        router.push(`/compose?to=${encodeURIComponent(contact.email)}`);
        onClose();
    };

    return (
        <Sheet open={!!contact} onOpenChange={(open) => !open && onClose()}>
            <SheetContent className="w-full sm:max-w-md flex flex-col">
                <SheetHeader className="pb-0">
                    <SheetTitle className="sr-only">Contact Details</SheetTitle>
                </SheetHeader>

                {/* Avatar + name */}
                <div className="flex flex-col items-center gap-3 py-6">
                    <PersonAvatar name={contact.name} seed={contact.email} className="h-20 w-20 text-2xl" />
                    <div className="text-center">
                        <h2 className="text-base font-semibold">{contact.name}</h2>
                        <p className="text-body-sm text-muted-foreground">{contact.email}</p>
                    </div>
                    <div className="flex gap-2 mt-1">
                        <Button size="sm" onClick={handleEmailContact}>
                            <Mail className="h-4 w-4" />
                            Send Email
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => { onEdit(contact); onClose(); }}>
                            <Edit2 className="h-4 w-4" />
                            Edit
                        </Button>
                    </div>
                </div>

                <Separator />

                {/* Details */}
                <div className="flex-1 overflow-y-auto space-y-5 py-6">
                    <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-md bg-muted">
                            <Building2 className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                            <p className="text-xs text-muted-foreground mb-0.5">Company</p>
                            <p className="text-sm font-medium">{contact.company}</p>
                        </div>
                    </div>

                    <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-md bg-muted">
                            <UserCircle className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                            <p className="text-xs text-muted-foreground mb-0.5">Role</p>
                            {contact.role ? <RoleTag role={contact.role} /> : <p className="text-sm text-muted-foreground">—</p>}
                        </div>
                    </div>

                    <div className="flex items-start gap-3">
                        <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-md bg-muted">
                            <BarChart2 className="h-4 w-4 text-muted-foreground" />
                        </div>
                        <div>
                            <p className="text-xs text-muted-foreground mb-0.5">Total Emails Sent</p>
                            <p className="text-sm font-medium">{contact.totalEmails}</p>
                        </div>
                    </div>

                    {contact.groups.length > 0 && (
                        <div className="flex items-start gap-3">
                            <div className="mt-0.5 flex h-8 w-8 items-center justify-center rounded-md bg-muted">
                                <Tags className="h-4 w-4 text-muted-foreground" />
                            </div>
                            <div>
                                <p className="text-xs text-muted-foreground mb-1.5">Groups</p>
                                <div className="flex flex-wrap gap-1.5">
                                    {contact.groups.map((g) => (
                                        <GroupTag key={g} group={g} />
                                    ))}
                                </div>
                            </div>
                        </div>
                    )}
                </div>
            </SheetContent>
        </Sheet>
    );
}
