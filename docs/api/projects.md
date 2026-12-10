# Project Update API & Schema Documentation

## Overview

Authorized users can update a project's `name`, `description`, and `status` via:

- `PATCH /api/projects/:projectId`
- `PATCH /api/organizations/:organizationId/projects/:projectId`

Both routes enforce Bearer JWT authentication, strict Zod input validation, server-side role authorization, organization/project tenant isolation, and atomic execution inside a Prisma transaction (`prisma.$transaction`).

---

## Authorization & Tenant Isolation

Authentication uses `Authorization: Bearer <token>` (HS256 JWT signed with `JWT_SECRET`). Role claims in the token are never trusted; permissions are resolved from PostgreSQL inside the transaction:

1. **Tenant Isolation**:
   - The actor must hold an active `Membership` in the target project's `organizationId`.
   - When `:organizationId` is specified in the route (or `organizationId` is included in the JWT claims), the actor must belong to that organization (`403 Forbidden` otherwise) and the target project must belong to that organization (`404 Not Found` otherwise).
   - `organizationId` and `id` cannot be modified in the request body (`400 Bad Request`).
2. **Role Authorization**:
   - Organization `OWNER` or `ADMIN` in the project's organization is allowed.
   - An organization `MEMBER` is allowed **only** if they have a `ProjectMember` record on the target `projectId` with `role = "MANAGER"`.
   - All other users (including project `MEMBER`, project `VIEWER`, managers of other projects, non-members of the project, or users without an active organization `Membership`) receive `403 Forbidden`.

---

## Request Specification

### Path Parameters

| Parameter | Required | Format | Description |
| --- | --- | --- | --- |
| `organizationId` | Only on nested route | UUID | Organization tenant identifier |
| `projectId` | Yes | UUID | Target project identifier |

### Request Body (`application/json`)

At least one of `name`, `description`, or `status` must be provided. Unknown or immutable fields (such as `id`, `organizationId`, `createdAt`) are rejected with `400 Bad Request`.

| Field | Type | Rules |
| --- | --- | --- |
| `name` | `string` (optional) | Trimmed; length `1..120` characters |
| `description` | `string \| null` (optional) | Trimmed when string; max `2000` characters; `null` clears description |
| `status` | `string` (optional) | One of `PLANNED`, `ACTIVE`, `ON_HOLD`, `COMPLETED`, `ARCHIVED` |

---

## API Examples

### 1. Update Project Details (`200 OK` — OWNER / ADMIN)

```bash
curl -X PATCH http://localhost:5000/api/projects/33333333-3333-4333-8333-333333333333 \
  -H "Authorization: Bearer <jwt_token>" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Alpha Core v2",
    "description": "Updated platform roadmap",
    "status": "ON_HOLD"
  }'
```

Response (`200 OK`):

```json
{
  "success": true,
  "message": "Project updated successfully",
  "data": {
    "id": "33333333-3333-4333-8333-333333333333",
    "organizationId": "11111111-1111-4111-8111-111111111111",
    "name": "Alpha Core v2",
    "description": "Updated platform roadmap",
    "status": "ON_HOLD",
    "createdAt": "2026-12-10T05:30:00.000Z",
    "updatedAt": "2026-12-10T05:45:12.000Z"
  }
}
```

### 2. Clear Description & Change Status (`200 OK` — Project Manager on Org-Scoped Route)

```bash
curl -X PATCH http://localhost:5000/api/organizations/11111111-1111-4111-8111-111111111111/projects/33333333-3333-4333-8333-333333333333 \
  -H "Authorization: Bearer <project_manager_jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "description": null,
    "status": "COMPLETED"
  }'
```

### 3. Forbidden Update (`403 Forbidden` — Regular Member or Cross-Tenant User)

```json
{
  "success": false,
  "message": "Only organization OWNER/ADMIN or project manager can update project details",
  "code": "FORBIDDEN"
}
```

### 4. Validation Error (`400 Bad Request` — Invalid Status / Empty Body / Immutable Field)

```bash
curl -X PATCH http://localhost:5000/api/projects/33333333-3333-4333-8333-333333333333 \
  -H "Authorization: Bearer <owner_jwt>" \
  -H "Content-Type: application/json" \
  -d '{
    "organizationId": "22222222-2222-4222-8222-222222222222"
  }'
```

Response (`400 Bad Request`):

```json
{
  "success": false,
  "message": "Unrecognized key(s) in object: 'organizationId'",
  "code": "VALIDATION_ERROR",
  "errors": [
    {
      "field": "body",
      "message": "Unrecognized key(s) in object: 'organizationId'"
    }
  ]
}
```

### 5. Unauthenticated (`401 Unauthorized`) & Not Found (`404 Not Found`)

- Missing, invalid, or expired Bearer token returns `401` with `code: "UNAUTHORIZED"`.
- Non-existent `projectId` (or project outside `:organizationId`) returns `404` with `code: "NOT_FOUND"`.

---

## Schema & Migration Changes

### `server/prisma/schema.prisma`

Added project-level membership support and tenant query indexes:

- Added `ProjectMember` model:
  - `id` (`String @id @default(uuid())`)
  - `projectId` (`String`, FK to `Project.id` with `onDelete: Cascade`)
  - `userId` (`String`, FK to `User.id` with `onDelete: Cascade`)
  - `role` (`String @default("MEMBER")`, e.g. `"MANAGER"`, `"MEMBER"`, `"VIEWER"`)
  - `createdAt`, `updatedAt`
  - `@@unique([projectId, userId])` and `@@index([userId])`
- Added relation `projectMemberships ProjectMember[]` on `User`
- Added relation `members ProjectMember[]` and `@@index([organizationId])` on `Project`
- Added `@@index([organizationId])` on `Membership`

### Migrations (`server/prisma/migrations/`)

1. `20261210000001_init`: Initial PostgreSQL schema baseline (`User`, `Organization`, `Membership`, `Project`, `Task`).
2. `20261210000002_add_project_members_and_indexes`: Creates `ProjectMember`, unique/foreign-key constraints, and `organizationId` indexes on `Membership` and `Project`.

Apply against PostgreSQL with:

```bash
npm run db:generate
npm run db:migrate
```
