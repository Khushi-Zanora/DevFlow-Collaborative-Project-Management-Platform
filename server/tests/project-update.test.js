import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createApp } from '../src/app.js';
import { createProjectService } from '../src/services/project.service.js';
import { signJwt } from '../src/utils/jwt.js';
import { PROJECT_STATUSES } from '../src/constants/project.constants.js';
import { createMockPrisma } from './helpers/mock-prisma.js';
import { injectRequest } from './helpers/http-inject.js';

process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test_jwt_secret_with_at_least_32_characters_long';

const IDS = {
  orgA: '11111111-1111-4111-8111-111111111111',
  orgB: '22222222-2222-4222-8222-222222222222',
  ownerA: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  adminA: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  managerA1: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  memberA1: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  viewerA1: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  nonProjectMemberA: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  removedOrgUser: '99999999-9999-4999-8999-999999999999',
  ownerB: '12121212-1212-4121-8121-121212121212',
  projectA1: '33333333-3333-4333-8333-333333333333',
  projectA2: '44444444-4444-4444-8444-444444444444',
  projectB1: '55555555-5555-4555-8555-555555555555',
  missingProject: '66666666-6666-4666-8666-666666666666'
};

function createTestSeed() {
  const baseDate = new Date('2026-12-01T10:00:00.000Z');
  return {
    organizations: [
      { id: IDS.orgA, name: 'Org Alpha', slug: 'org-alpha', createdAt: baseDate },
      { id: IDS.orgB, name: 'Org Beta', slug: 'org-beta', createdAt: baseDate }
    ],
    memberships: [
      { id: crypto.randomUUID(), userId: IDS.ownerA, organizationId: IDS.orgA, role: 'OWNER' },
      { id: crypto.randomUUID(), userId: IDS.adminA, organizationId: IDS.orgA, role: 'ADMIN' },
      { id: crypto.randomUUID(), userId: IDS.managerA1, organizationId: IDS.orgA, role: 'MEMBER' },
      { id: crypto.randomUUID(), userId: IDS.memberA1, organizationId: IDS.orgA, role: 'MEMBER' },
      { id: crypto.randomUUID(), userId: IDS.viewerA1, organizationId: IDS.orgA, role: 'MEMBER' },
      { id: crypto.randomUUID(), userId: IDS.nonProjectMemberA, organizationId: IDS.orgA, role: 'MEMBER' },
      { id: crypto.randomUUID(), userId: IDS.ownerB, organizationId: IDS.orgB, role: 'OWNER' }
    ],
    projects: [
      {
        id: IDS.projectA1,
        organizationId: IDS.orgA,
        name: 'Alpha Core',
        description: 'Initial project description',
        status: 'ACTIVE',
        createdAt: baseDate,
        updatedAt: baseDate
      },
      {
        id: IDS.projectA2,
        organizationId: IDS.orgA,
        name: 'Alpha Secondary',
        description: 'Second project in Org A',
        status: 'PLANNED',
        createdAt: baseDate,
        updatedAt: baseDate
      },
      {
        id: IDS.projectB1,
        organizationId: IDS.orgB,
        name: 'Beta Secret',
        description: 'Org B project',
        status: 'ACTIVE',
        createdAt: baseDate,
        updatedAt: baseDate
      }
    ],
    projectMembers: [
      {
        id: crypto.randomUUID(),
        projectId: IDS.projectA1,
        userId: IDS.managerA1,
        role: 'MANAGER',
        createdAt: baseDate,
        updatedAt: baseDate
      },
      {
        id: crypto.randomUUID(),
        projectId: IDS.projectA1,
        userId: IDS.memberA1,
        role: 'MEMBER',
        createdAt: baseDate,
        updatedAt: baseDate
      },
      {
        id: crypto.randomUUID(),
        projectId: IDS.projectA1,
        userId: IDS.viewerA1,
        role: 'VIEWER',
        createdAt: baseDate,
        updatedAt: baseDate
      },
      // Stale project manager membership without an active organization membership
      {
        id: crypto.randomUUID(),
        projectId: IDS.projectA1,
        userId: IDS.removedOrgUser,
        role: 'MANAGER',
        createdAt: baseDate,
        updatedAt: baseDate
      }
    ]
  };
}

async function startTestServer(initialSeed = createTestSeed()) {
  const mockPrisma = createMockPrisma(initialSeed);
  const service = createProjectService(mockPrisma);
  const app = createApp({ projectService: service });

  return {
    mockPrisma,
    service,
    async request(path, { method = 'PATCH', token, body, rawBody, headers = {} } = {}) {
      const requestHeaders = { ...headers };
      if (token) {
        requestHeaders.authorization = `Bearer ${token}`;
      }

      const res = await injectRequest(app, {
        method,
        path,
        headers: requestHeaders,
        body,
        rawBody
      });
      return { status: res.status, json: res.json };
    },
    async close() {}
  };
}

function tokenFor(userId, extraClaims = {}, options = {}) {
  return signJwt({ sub: userId, ...extraClaims }, process.env.JWT_SECRET, options);
}

test('Positive cases: OWNER, ADMIN, and project MANAGER can update project details', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  // 1. OWNER updates name, description, and status
  const originalCreatedAt = ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectA1).createdAt.toISOString();
  const originalUpdatedAt = ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectA1).updatedAt.getTime();
  const ownerRes = await ctx.request(`/api/projects/${IDS.projectA1}`, {
    token: tokenFor(IDS.ownerA),
    body: {
      name: '  Alpha Core v2  ',
      description: '  Updated platform roadmap  ',
      status: 'ON_HOLD'
    }
  });
  assert.equal(ownerRes.status, 200);
  assert.equal(ownerRes.json.success, true);
  assert.equal(ownerRes.json.message, 'Project updated successfully');
  assert.equal(ownerRes.json.data.id, IDS.projectA1);
  assert.equal(ownerRes.json.data.organizationId, IDS.orgA);
  assert.equal(ownerRes.json.data.name, 'Alpha Core v2');
  assert.equal(ownerRes.json.data.description, 'Updated platform roadmap');
  assert.equal(ownerRes.json.data.status, 'ON_HOLD');
  assert.equal(ownerRes.json.data.createdAt, originalCreatedAt);
  assert.ok(new Date(ownerRes.json.data.updatedAt).getTime() > originalUpdatedAt);
  assert.equal(ctx.mockPrisma.transactionCallCount, 1);

  // 2. ADMIN performs partial update (name only)
  const adminRes = await ctx.request(`/api/projects/${IDS.projectA1}`, {
    token: tokenFor(IDS.adminA),
    body: { name: 'Alpha Core v3' }
  });
  assert.equal(adminRes.status, 200);
  assert.equal(adminRes.json.data.name, 'Alpha Core v3');
  assert.equal(adminRes.json.data.description, 'Updated platform roadmap');
  assert.equal(adminRes.json.data.status, 'ON_HOLD');

  // 3. Project MANAGER (org MEMBER + ProjectMember MANAGER) clears description and updates status
  const managerRes = await ctx.request(`/api/projects/${IDS.projectA1}`, {
    token: tokenFor(IDS.managerA1),
    body: { description: null, status: 'COMPLETED' }
  });
  assert.equal(managerRes.status, 200);
  assert.equal(managerRes.json.data.name, 'Alpha Core v3');
  assert.equal(managerRes.json.data.description, null);
  assert.equal(managerRes.json.data.status, 'COMPLETED');

  // 4. Organization-scoped route + token organizationId claim + all valid statuses
  for (const status of PROJECT_STATUSES) {
    const res = await ctx.request(`/api/organizations/${IDS.orgA}/projects/${IDS.projectA1}`, {
      token: tokenFor(IDS.managerA1, { organizationId: IDS.orgA }),
      body: { status }
    });
    assert.equal(res.status, 200);
    assert.equal(res.json.data.status, status);
  }
});

test('Permission & tenant isolation cases: forbidden updates are rejected and leave project unchanged', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const originalA1 = { ...ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectA1) };
  const originalA2 = { ...ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectA2) };
  const originalB1 = { ...ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectB1) };

  const forbiddenAttempts = [
    {
      label: 'Project MEMBER cannot update project',
      path: `/api/projects/${IDS.projectA1}`,
      token: tokenFor(IDS.memberA1)
    },
    {
      label: 'Project VIEWER cannot update project',
      path: `/api/projects/${IDS.projectA1}`,
      token: tokenFor(IDS.viewerA1)
    },
    {
      label: 'Org MEMBER without project membership cannot update project',
      path: `/api/projects/${IDS.projectA1}`,
      token: tokenFor(IDS.nonProjectMemberA)
    },
    {
      label: 'Project MANAGER of projectA1 cannot update projectA2 in same org',
      path: `/api/projects/${IDS.projectA2}`,
      token: tokenFor(IDS.managerA1)
    },
    {
      label: 'Spoofed role claim in JWT does not bypass server-side authorization',
      path: `/api/projects/${IDS.projectA1}`,
      token: tokenFor(IDS.memberA1, { role: 'OWNER', projectRole: 'MANAGER' })
    },
    {
      label: 'Stale ProjectMember MANAGER without org Membership is denied',
      path: `/api/projects/${IDS.projectA1}`,
      token: tokenFor(IDS.removedOrgUser)
    },
    {
      label: 'Org A OWNER cannot update Org B project via /api/projects/:projectId',
      path: `/api/projects/${IDS.projectB1}`,
      token: tokenFor(IDS.ownerA)
    },
    {
      label: 'Org A OWNER cannot update Org B project via /api/organizations/:orgB/projects/:projectB',
      path: `/api/organizations/${IDS.orgB}/projects/${IDS.projectB1}`,
      token: tokenFor(IDS.ownerA)
    },
    {
      label: 'Token organizationId mismatching route organizationId is forbidden',
      path: `/api/organizations/${IDS.orgA}/projects/${IDS.projectA1}`,
      token: tokenFor(IDS.ownerA, { organizationId: IDS.orgB })
    },
    {
      label: 'Token organizationId mismatching project organizationId is forbidden',
      path: `/api/projects/${IDS.projectB1}`,
      token: tokenFor(IDS.ownerB, { organizationId: IDS.orgA })
    }
  ];

  for (const attempt of forbiddenAttempts) {
    const res = await ctx.request(attempt.path, {
      token: attempt.token,
      body: { name: 'Hacked Name', status: 'ARCHIVED' }
    });
    assert.equal(res.status, 403, attempt.label);
    assert.equal(res.json.success, false, attempt.label);
    assert.equal(res.json.code, 'FORBIDDEN', attempt.label);
  }

  // Cross-tenant scoped URL with Org A membership and Org B projectId returns 404
  const crossTenantScoped = await ctx.request(
    `/api/organizations/${IDS.orgA}/projects/${IDS.projectB1}`,
    {
      token: tokenFor(IDS.ownerA),
      body: { name: 'Cross Tenant Probe' }
    }
  );
  assert.equal(crossTenantScoped.status, 404);
  assert.equal(crossTenantScoped.json.success, false);
  assert.equal(crossTenantScoped.json.code, 'NOT_FOUND');

  // Confirm zero unintended mutations occurred
  assert.equal(ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectA1).name, originalA1.name);
  assert.equal(ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectA2).name, originalA2.name);
  assert.equal(ctx.mockPrisma.state.projects.find((p) => p.id === IDS.projectB1).name, originalB1.name);
});

test('Authentication negative cases: missing, malformed, tampered, or expired tokens return 401', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const unsignedNoneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  const unsignedNonePayload = Buffer.from(JSON.stringify({ sub: IDS.ownerA })).toString('base64url');
  const algNoneToken = `${unsignedNoneHeader}.${unsignedNonePayload}.`;

  const badTokens = [
    { label: 'Missing Authorization header', headers: {} },
    { label: 'Non-Bearer scheme', headers: { Authorization: 'Basic dXNlcjpwYXNz' } },
    { label: 'Malformed token', token: 'not-a-jwt' },
    { label: 'Wrong secret signature', token: signJwt({ sub: IDS.ownerA }, 'different_secret_with_at_least_32_characters') },
    { label: 'Expired token', token: tokenFor(IDS.ownerA, {}, { expiresInSeconds: -10 }) },
    { label: 'Not-yet-active token (nbf in future)', token: tokenFor(IDS.ownerA, { nbf: Math.floor(Date.now() / 1000) + 300 }) },
    { label: 'Algorithm none attack', token: algNoneToken },
    { label: 'Invalid subject UUID', token: tokenFor('not-a-uuid') }
  ];

  for (const item of badTokens) {
    const res = await ctx.request(`/api/projects/${IDS.projectA1}`, {
      token: item.token,
      headers: item.headers,
      body: { name: 'Should Fail' }
    });
    assert.equal(res.status, 401, item.label);
    assert.equal(res.json.success, false, item.label);
    assert.equal(res.json.code, 'UNAUTHORIZED', item.label);
  }
});

test('Negative & boundary cases: invalid IDs, immutable fields, malformed JSON, and field lengths', async (t) => {
  const ctx = await startTestServer();
  t.after(() => ctx.close());

  const ownerToken = tokenFor(IDS.ownerA);

  // Missing project returns 404
  const notFoundRes = await ctx.request(`/api/projects/${IDS.missingProject}`, {
    token: ownerToken,
    body: { name: 'Valid Name' }
  });
  assert.equal(notFoundRes.status, 404);
  assert.equal(notFoundRes.json.success, false);
  assert.equal(notFoundRes.json.code, 'NOT_FOUND');

  // Invalid UUID path params return 400
  const badProjectIdRes = await ctx.request('/api/projects/not-a-uuid', {
    token: ownerToken,
    body: { name: 'Valid Name' }
  });
  assert.equal(badProjectIdRes.status, 400);
  assert.equal(badProjectIdRes.json.code, 'VALIDATION_ERROR');

  const badOrgIdRes = await ctx.request(`/api/organizations/bad-org-id/projects/${IDS.projectA1}`, {
    token: ownerToken,
    body: { name: 'Valid Name' }
  });
  assert.equal(badOrgIdRes.status, 400);
  assert.equal(badOrgIdRes.json.code, 'VALIDATION_ERROR');

  // Malformed JSON body returns 400
  const malformedJsonRes = await ctx.request(`/api/projects/${IDS.projectA1}`, {
    token: ownerToken,
    rawBody: '{"name": "Broken'
  });
  assert.equal(malformedJsonRes.status, 400);
  assert.equal(malformedJsonRes.json.success, false);
  assert.equal(malformedJsonRes.json.code, 'INVALID_JSON');

  // Empty object and forbidden immutable/unknown fields return 400
  const invalidPayloads = [
    { label: 'Missing body', body: undefined },
    { label: 'Empty body', body: {} },
    { label: 'Array body', body: ['name'] },
    { label: 'Immutable organizationId update', body: { name: 'Moved', organizationId: IDS.orgB } },
    { label: 'Immutable id update', body: { id: IDS.projectB1 } },
    { label: 'Unknown extra field', body: { name: 'Valid', extraField: true } },
    { label: 'Empty name', body: { name: '' } },
    { label: 'Whitespace-only name', body: { name: '   ' } },
    { label: 'Name over 120 chars', body: { name: 'a'.repeat(121) } },
    { label: 'Non-string name', body: { name: 12345 } },
    { label: 'Null name', body: { name: null } },
    { label: 'Description over 2000 chars', body: { description: 'd'.repeat(2001) } },
    { label: 'Non-string description', body: { description: { text: 'obj' } } },
    { label: 'Invalid status enum', body: { status: 'DELETED' } },
    { label: 'Lowercase status enum', body: { status: 'active' } },
    { label: 'Null status', body: { status: null } }
  ];

  for (const item of invalidPayloads) {
    const res = await ctx.request(`/api/projects/${IDS.projectA1}`, {
      token: ownerToken,
      body: item.body
    });
    assert.equal(res.status, 400, item.label);
    assert.equal(res.json.success, false, item.label);
    assert.equal(res.json.code, 'VALIDATION_ERROR', item.label);
    assert.ok(Array.isArray(res.json.errors) && res.json.errors.length > 0, item.label);
  }

  // Exact boundary valid values succeed
  const minBoundaryRes = await ctx.request(`/api/projects/${IDS.projectA1}`, {
    token: ownerToken,
    body: { name: 'X', description: '' }
  });
  assert.equal(minBoundaryRes.status, 200);
  assert.equal(minBoundaryRes.json.data.name, 'X');
  assert.equal(minBoundaryRes.json.data.description, '');

  const maxBoundaryRes = await ctx.request(`/api/projects/${IDS.projectA1}`, {
    token: ownerToken,
    body: { name: 'a'.repeat(120), description: 'd'.repeat(2000) }
  });
  assert.equal(maxBoundaryRes.status, 200);
  assert.equal(maxBoundaryRes.json.data.name.length, 120);
  assert.equal(maxBoundaryRes.json.data.description.length, 2000);
});

test('Transaction atomicity: failed transaction rolls back without partial persistence', async () => {
  const seed = createTestSeed();
  const mockPrisma = createMockPrisma(seed);
  const originalTransaction = mockPrisma.$transaction.bind(mockPrisma);

  // Wrap $transaction to simulate a failure right after tx.project.update inside the transaction
  const failingTxPrisma = {
    ...mockPrisma,
    async $transaction(callback) {
      return originalTransaction(async (tx) => {
        const result = await callback(tx);
        // Simulate mid-transaction failure after mutation before commit
        assert.equal(result.name, 'Rolled Back Name');
        throw new Error('Simulated transaction failure');
      });
    }
  };

  const service = createProjectService(failingTxPrisma);

  await assert.rejects(
    () =>
      service.updateProjectDetails({
        projectId: IDS.projectA1,
        actorUserId: IDS.ownerA,
        updates: { name: 'Rolled Back Name', status: 'ARCHIVED' }
      }),
    /Simulated transaction failure/
  );

  const persisted = mockPrisma.state.projects.find((p) => p.id === IDS.projectA1);
  assert.equal(persisted.name, 'Alpha Core');
  assert.equal(persisted.status, 'ACTIVE');
});
