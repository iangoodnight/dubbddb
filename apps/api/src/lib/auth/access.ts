import { createAccessControl } from 'better-auth/plugins/access';
import { z } from 'zod';

/**
 * The roles, in order: each adds to the rights of those before it (ADR 0016). A
 * new account is a contributor.
 */
export const roles = ['contributor', 'trusted', 'moderator', 'admin'] as const;

/** One of the roles, from `contributor` to `admin`. */
export type Role = (typeof roles)[number];

/**
 * What an account can do, by resource and action. The edit model (#49 to #52)
 * uses `edit`; accounts and invitations use the rest.
 */
const statements = {
  account: ['list', 'grant-trusted', 'grant-any', 'suspend'],
  edit: ['propose', 'withdraw', 'apply', 'review', 'revert'],
  invitation: ['create', 'list', 'revoke'],
} as const;

/** A permission a route can require: one action on one resource. */
export type Permission = {
  [Resource in keyof Statements]: Readonly<
    Record<Resource, readonly [Statements[Resource][number]]>
  >;
}[keyof Statements];

type Statements = typeof statements;

export const accessControl = createAccessControl(statements);

const contributor = {
  edit: ['propose', 'withdraw'],
} as const;

const trusted = {
  edit: [...contributor.edit, 'apply'],
} as const;

const moderator = {
  account: ['list', 'grant-trusted', 'suspend'],
  edit: [...trusted.edit, 'review', 'revert'],
  invitation: ['create', 'list', 'revoke'],
} as const;

const admin = {
  ...moderator,
  account: [...moderator.account, 'grant-any'],
} as const;

/** Each role's permissions, as Better Auth's access control holds them. */
export const rolePermissions = {
  admin: accessControl.newRole(admin),
  contributor: accessControl.newRole(contributor),
  moderator: accessControl.newRole(moderator),
  trusted: accessControl.newRole(trusted),
} as const satisfies Record<Role, unknown>;

/** Whether an account with `role` has `permission`. */
export function hasPermission(role: Role, permission: Permission): boolean {
  return rolePermissions[role].authorize(permission).success;
}

/**
 * Where `role` stands among the roles: 0 for a contributor, 3 for an admin. An
 * account acts only on accounts below its own.
 */
export function rankOf(role: Role): number {
  return roles.indexOf(role);
}

/**
 * `value` as a role. The database holds only roles, so anything else is a
 * fault, and throws.
 */
export function roleOf(value: unknown): Role {
  return z.enum(roles).parse(value);
}
