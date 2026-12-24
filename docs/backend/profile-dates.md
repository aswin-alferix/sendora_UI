# Profile: Date of Birth and Work Anniversary

**For:** sendors_API (NestJS)
**From:** Sendora UI
**Status:** UI is done (Settings → Profile). It calls the endpoint below, so saving fails until this ships.

The user enters these two dates themselves in Settings → Profile. They are **not** synced from Microsoft.

## 1. Schema (`src/users/schemas/user.schema.ts`)

Store them as plain calendar dates (`"YYYY-MM-DD"` strings). Don't use `Date`, because a date of birth has no time zone and a `Date` can shift by a day.

```ts
/** "YYYY-MM-DD", entered by the user. */
@Prop({ type: String, default: null })
dateOfBirth?: string | null;

/** Date of joining / work anniversary, "YYYY-MM-DD", entered by the user. */
@Prop({ type: String, default: null })
dateOfJoining?: string | null;
```

## 2. Return them from `/api/auth/me`

`UsersService.toPublic()` (`src/users/users.service.ts`) adds both fields to `PublicUser`:

```json
{ "user": { "id": "...", "email": "...", "name": "...",
            "dateOfBirth": "1998-05-14", "dateOfJoining": "2024-08-01", "...": "..." } }
```

Send `null` when not set.

## 3. New endpoint: `PATCH /api/users/me`

The user edits **their own** dates. Put it in `UsersController`.

> `UsersController` has `@Roles('admin')` at class level. Either put this route in a controller without that decorator, or override it on the route, so that every signed-in user can edit their own profile and not only admins.

Request (both optional; `null` clears the date):

```json
{ "dateOfBirth": "1998-05-14", "dateOfJoining": null }
```

DTO and validation:

```ts
export class UpdateMyProfileDto {
  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfBirth?: string | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null)
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dateOfJoining?: string | null;
}
```

Service rules (return 400 with a readable message when broken):

- Must be a real calendar date (reject `2026-02-30`).
- Neither date can be in the future.
- `dateOfBirth` no more than 100 years ago, and `dateOfJoining` no more than 60 years ago (the UI's date pickers use the same ranges).
- If both are set, `dateOfJoining` must be after `dateOfBirth`.

Update only the fields present in the body, scoped to `user.id` from the token (never take a user id from the request).

Response: `{ "user": <same shape as /api/auth/me> }`. The UI reloads `/api/auth/me` after saving either way.

## 4. Privacy

A date of birth is personal data:

- Only the user themselves can read or change it through `/auth/me` and `/users/me`.
- Don't add it to `GET /api/users/admins` or any list or share endpoint.
- Don't log request bodies for this route.

## Already done on the UI

| File | Change |
|---|---|
| `src/app/settings/page.tsx` | Profile → Profile Details has "Date of Birth" and "Work Anniversary (Date of Joining)" date pickers. Save / Cancel appear only after a change, and Save calls `PATCH /api/users/me` |
| `src/components/shared/DateField.tsx` | New date field (calendar with month and year dropdowns, Clear) |
| `src/components/shared/MonthCalendar.tsx` | Optional month/year dropdowns (`yearRange`) |
| `src/contexts/AuthContext.tsx` | `AuthUser` has `dateOfBirth` and `dateOfJoining` |
