# Security Specification — EDC-VideoNexus Firestore Rules

## 1. Data Invariants
1. Every document under `/users/{userId}` and its subcollections (`/private/info`, `/projects/{projectId}`, `/tasks/{taskId}`) is strictly owned by `request.auth.uid == userId` with verified email (`request.auth.token.email_verified == true`).
2. Document IDs (`userId`, `projectId`, `taskId`) must match `^[a-zA-Z0-9_\-]+$` and be `<= 128` characters.
3. Immutable fields (`uid`, `id`, `ownerId`, `createdAt`) cannot be modified after creation; `createdAt` must equal `request.time` on create and `updatedAt` must equal `request.time` on create and update.
4. PII (`email`) is isolated in `/users/{userId}/private/info` and never exposed to non-owners.
5. Every `Task` must reference an existing `Project` owned by the same user (`exists(/databases/$(database)/documents/users/$(userId)/projects/$(incoming().projectId))`), except standalone queue tasks whose `projectId` is validated against `^[a-zA-Z0-9_\-]+$`.

## 2. Adversarial Payloads Covered
1. Unauthenticated read/write to `/users/{userId}` -> DENIED
2. Unverified email write (`email_verified: false`) -> DENIED
3. Cross-user read/list/write (`auth.uid != userId`) -> DENIED
4. Shadow field injection (`isAdmin: true`, `role: "admin"`) -> DENIED via `keys().hasOnly(...)`
5. Spoofed `ownerId` on project create (`ownerId != request.auth.uid`) -> DENIED
6. Mutating `createdAt` or `ownerId` on update -> DENIED
7. Client-forged timestamp (`updatedAt != request.time`) -> DENIED
8. Oversized ID poisoning (`> 128` chars or invalid chars) -> DENIED
9. Oversized `avatarDataUrl` (`> 200000` chars) -> DENIED
10. Invalid `themePreference` enum (`"rainbow"`) -> DENIED
11. Invalid `Task.status` enum (`"hacked"`) -> DENIED
12. Terminal lock bypass on completed task -> DENIED when modifying immutable fields
