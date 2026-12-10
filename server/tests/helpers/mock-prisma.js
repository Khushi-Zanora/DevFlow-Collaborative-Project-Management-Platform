function cloneRow(row) {
  if (!row) return null;
  return {
    ...row,
    ...(row.createdAt instanceof Date ? { createdAt: new Date(row.createdAt.getTime()) } : {}),
    ...(row.updatedAt instanceof Date ? { updatedAt: new Date(row.updatedAt.getTime()) } : {})
  };
}

function applySelect(row, select) {
  if (!row) return null;
  if (!select) return cloneRow(row);
  const picked = {};
  for (const [key, enabled] of Object.entries(select)) {
    if (enabled && key in row) {
      picked[key] = row[key] instanceof Date ? new Date(row[key].getTime()) : row[key];
    }
  }
  return picked;
}

/**
 * In-memory transactional Prisma test double mirroring Membership, Project, and ProjectMember models.
 */
export function createMockPrisma(initialState = {}) {
  let state = {
    users: (initialState.users || []).map(cloneRow),
    organizations: (initialState.organizations || []).map(cloneRow),
    memberships: (initialState.memberships || []).map(cloneRow),
    projects: (initialState.projects || []).map(cloneRow),
    projectMembers: (initialState.projectMembers || []).map(cloneRow)
  };

  let transactionCallCount = 0;

  function buildClient(store) {
    return {
      membership: {
        async findUnique({ where, select }) {
          const key = where?.userId_organizationId;
          const match = key
            ? store.memberships.find(
                (m) => m.userId === key.userId && m.organizationId === key.organizationId
              )
            : store.memberships.find((m) => m.id === where?.id);
          return applySelect(match || null, select);
        }
      },
      project: {
        async findUnique({ where, select }) {
          const match = store.projects.find((p) => {
            if (where?.id !== undefined && p.id !== where.id) return false;
            if (where?.organizationId !== undefined && p.organizationId !== where.organizationId) {
              return false;
            }
            return true;
          });
          return applySelect(match || null, select);
        },
        async update({ where, data, select }) {
          const idx = store.projects.findIndex((p) => {
            if (where?.id !== undefined && p.id !== where.id) return false;
            if (where?.organizationId !== undefined && p.organizationId !== where.organizationId) {
              return false;
            }
            return true;
          });
          if (idx === -1) {
            const err = new Error('Record to update not found');
            err.code = 'P2025';
            throw err;
          }
          const current = store.projects[idx];
          const updated = {
            ...current,
            ...data,
            updatedAt: new Date(Math.max(Date.now(), current.updatedAt.getTime() + 1))
          };
          store.projects[idx] = updated;
          return applySelect(updated, select);
        }
      },
      projectMember: {
        async findUnique({ where, select }) {
          const key = where?.projectId_userId;
          const match = key
            ? store.projectMembers.find(
                (pm) => pm.projectId === key.projectId && pm.userId === key.userId
              )
            : store.projectMembers.find((pm) => pm.id === where?.id);
          return applySelect(match || null, select);
        }
      }
    };
  }

  return {
    get state() {
      return state;
    },
    get transactionCallCount() {
      return transactionCallCount;
    },
    ...buildClient(state),
    async $transaction(callback) {
      transactionCallCount += 1;
      const snapshot = {
        users: state.users.map(cloneRow),
        organizations: state.organizations.map(cloneRow),
        memberships: state.memberships.map(cloneRow),
        projects: state.projects.map(cloneRow),
        projectMembers: state.projectMembers.map(cloneRow)
      };
      const txClient = buildClient(snapshot);
      const result = await callback(txClient);
      state = snapshot;
      return result;
    }
  };
}
