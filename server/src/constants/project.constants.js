export const ORG_ROLES = Object.freeze({
  OWNER: 'OWNER',
  ADMIN: 'ADMIN',
  MEMBER: 'MEMBER'
});

export const ORG_PROJECT_MANAGER_ROLES = new Set([
  ORG_ROLES.OWNER,
  ORG_ROLES.ADMIN
]);

export const PROJECT_ROLES = Object.freeze({
  MANAGER: 'MANAGER',
  MEMBER: 'MEMBER',
  VIEWER: 'VIEWER'
});

export const PROJECT_STATUSES = Object.freeze([
  'PLANNED',
  'ACTIVE',
  'ON_HOLD',
  'COMPLETED',
  'ARCHIVED'
]);
