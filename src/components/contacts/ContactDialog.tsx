"use client";

import { useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { User } from "lucide-react";
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MultiSelect } from "@/components/shared/MultiSelect";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";

const schema = z.object({
    name: z.string().min(1, "Full name is required"),
    email: z.string().email("Enter a valid email address"),
    company: z.string(),
    role: z.string().min(1, "Role is required"),
    groups: z.array(z.string()),
});

type FormData = z.infer<typeof schema>;

interface ContactData {
    id?: string;
    name: string;
    email: string;
    company: string;
    role: string;
    groups: string[];
}

interface ContactDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Resolve false to keep the dialog open (e.g. the save failed). */
    onSubmit: (contact: ContactData) => void | Promise<boolean | void>;
    editContact?: ContactData | null;
    roleOptions: string[];
    groupOptions: string[];
}

export const ContactDialog = ({
    open,
    onOpenChange,
    onSubmit,
    editContact,
    roleOptions,
    groupOptions,
}: ContactDialogProps) => {
    const isEditMode = !!editContact;

    const { register, handleSubmit, control, reset, watch, setValue, formState: { errors, isDirty, isSubmitting } } = useForm<FormData>({
        resolver: zodResolver(schema),
        defaultValues: {
            name: "",
            email: "",
            company: "",
            role: roleOptions[0] ?? "",
            groups: [],
        },
    });

    useEffect(() => {
        if (open && editContact) {
            reset({
                name: editContact.name,
                email: editContact.email,
                company: editContact.company,
                role: editContact.role,
                groups: editContact.groups ?? [],
            });
        } else if (!open) {
            reset({ name: "", email: "", company: "", role: roleOptions[0] ?? "", groups: [] });
        }
    }, [open, editContact, roleOptions, reset]);

    const selectedGroups = watch("groups");

    const onFormSubmit = async (data: FormData) => {
        // Nothing changed — don't hit the API.
        if (isEditMode && !isDirty) return;
        const saved = await onSubmit({ id: editContact?.id, ...data, company: data.company.trim() });
        if (saved !== false) onOpenChange(false);
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-accent">
                            <User className="h-5 w-5 text-accent-foreground" />
                        </div>
                        <div>
                            <DialogTitle>{isEditMode ? "Edit Contact" : "Add New Contact"}</DialogTitle>
                            <DialogDescription>
                                {isEditMode ? "Update the contact information below." : "Fill in the details to add a new contact."}
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4 mt-4">
                    <div className="space-y-1.5">
                        <Label htmlFor="contact-name">Full Name <span className="text-destructive">*</span></Label>
                        <Input id="contact-name" placeholder="Enter full name" {...register("name")} aria-invalid={!!errors.name} />
                        {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="contact-email">Email Address <span className="text-destructive">*</span></Label>
                        <Input id="contact-email" type="email" placeholder="Enter email address" {...register("email")} aria-invalid={!!errors.email} />
                        {errors.email && <p className="text-xs text-destructive">{errors.email.message}</p>}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="contact-company">Company</Label>
                        <Input id="contact-company" placeholder="Enter company name" {...register("company")} aria-invalid={!!errors.company} />
                        {errors.company && <p className="text-xs text-destructive">{errors.company.message}</p>}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="contact-role">Role</Label>
                        <Controller
                            name="role"
                            control={control}
                            render={({ field }) => (
                                <Select value={field.value} onValueChange={field.onChange}>
                                    <SelectTrigger id="contact-role">
                                        <SelectValue placeholder="Select a role" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {roleOptions.map((option) => (
                                            <SelectItem key={option} value={option}>{option}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            )}
                        />
                        {errors.role && <p className="text-xs text-destructive">{errors.role.message}</p>}
                    </div>

                    <div className="space-y-1.5">
                        <Label htmlFor="contact-groups">Groups</Label>
                        {groupOptions.length > 0 ? (
                            <MultiSelect
                                id="contact-groups"
                                options={groupOptions}
                                value={selectedGroups}
                                onChange={(next) => setValue("groups", next, { shouldDirty: true })}
                                placeholder="Select groups"
                                searchPlaceholder="Search groups…"
                                emptyText="No groups match"
                            />
                        ) : (
                            <p className="text-sm text-muted-foreground">No groups available. Create them from Manage → Groups.</p>
                        )}
                    </div>

                    <DialogFooter className="pt-4">
                        <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
                        <Button type="submit" disabled={isSubmitting || (isEditMode && !isDirty)}>
                            {isEditMode ? "Save Changes" : "Add Contact"}
                        </Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    );
};
