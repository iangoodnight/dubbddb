import { z } from 'zod';

import { idSchema } from './catalog.ts';
import { listSchema } from './list.ts';
import type { ReadonlyDeep } from './readonly.ts';

/** The fewest and most characters a public name may have. */
const publicNameLength = { max: 32, min: 2 } as const;

/** The most characters a suspension's reason may have. */
const reasonMaxLength = 500;

/**
 * The license every curator agrees to before a first edit: CC0 1.0, by its SPDX
 * id (ADR 0015).
 */
export const contributionLicense = 'CC0-1.0';

/** An account's role. Each adds to the rights of those before it (ADR 0016). */
export const roleSchema = z
  .enum(['contributor', 'trusted', 'moderator', 'admin'])
  .meta({
    description:
      'What the account may do. Each role adds to the rights of those before it.',
    examples: ['contributor'],
    id: 'Role',
  });

/** An account's role, from `contributor` to `admin` (ADR 0016). */
export type Role = z.infer<typeof roleSchema>;

/**
 * The name an account's edits show (ADR 0017): letters in any script and
 * digits, with single spaces, periods, hyphens, or underscores between them.
 * Names are unique whatever their case.
 */
export const publicNameSchema = z
  .string()
  .min(publicNameLength.min)
  .max(publicNameLength.max)
  .regex(/^[\p{L}\p{N}]+(?:[ \-._][\p{L}\p{N}]+)*$/v)
  .meta({
    description:
      'The name shown on the account’s edits: 2 to 32 letters and digits, with single spaces, periods, hyphens, or underscores between them.',
    examples: ['Ada Example'],
  });

/** The body of `GET /v1/account`: the signed-in account. */
export const accountSchema = z
  .object({
    email: z.email().meta({
      description: 'The address the account signs in with by code.',
      examples: ['ada@example.com'],
    }),
    id: idSchema.meta({
      description: "The account's id.",
      examples: ['0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d'],
    }),
    licenseAgreedAt: z.iso
      .datetime()
      .optional()
      .meta({
        description:
          'When the account agreed to the contribution license, CC0 1.0. Missing until it does, and an account edits only once it has.',
        examples: ['2027-01-15T18:30:00Z'],
      }),
    publicName: publicNameSchema.optional(),
    role: roleSchema,
  })
  .meta({ description: 'The signed-in account.', id: 'Account' });

/** The signed-in account, as `GET /v1/account` returns it. */
export type Account = ReadonlyDeep<z.infer<typeof accountSchema>>;

/**
 * The body of `PATCH /v1/account`, a JSON merge patch: what the account may
 * change about itself.
 */
export const accountPatchSchema = z
  .strictObject({ publicName: publicNameSchema.optional() })
  .meta({
    description: 'A change to the signed-in account.',
    id: 'AccountPatch',
  });

/** The body of `PUT /v1/account/license`: the license the account agrees to. */
export const licenseAgreementSchema = z
  .strictObject({
    license: z.literal(contributionLicense).meta({
      description: 'The SPDX id of the license in force: CC0-1.0.',
      examples: [contributionLicense],
    }),
  })
  .meta({
    description: 'An agreement to the contribution license.',
    id: 'LicenseAgreement',
  });

/** A moment, as the examples show one. */
const exampleTime = '2027-01-15T18:30:00Z';

/** An id, as the examples show one. */
const exampleId = '0194d3a2-6f1b-7c3e-9a5d-2b4c6e8f0a1d';

/**
 * A session of the signed-in account, as its account page lists it (ADR 0016).
 */
export const sessionSchema = z
  .object({
    createdAt: z.iso
      .datetime()
      .meta({ description: 'When it began.', examples: [exampleTime] }),
    expiresAt: z.iso.datetime().meta({
      description: 'When it ends unless it is used, which moves its end.',
      examples: ['2027-02-14T18:30:00Z'],
    }),
    id: idSchema.meta({
      description: "The session's id.",
      examples: [exampleId],
    }),
    ipAddress: z
      .string()
      .optional()
      .meta({
        description:
          'The address it began from: an IPv6 address only as its first half.',
        examples: ['203.0.113.7'],
      }),
    isCurrent: z.boolean().meta({
      description: 'Whether it is the session that asked.',
      examples: [true],
    }),
    userAgent: z
      .string()
      .optional()
      .meta({
        description: 'The browser it began in, as the browser named itself.',
        examples: [
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 15_2) Firefox/146.0',
        ],
      }),
  })
  .meta({ description: 'A session of the signed-in account.', id: 'Session' });

/** The body of `GET /v1/account/sessions`. */
export const sessionListSchema = listSchema(sessionSchema, {
  description: 'The signed-in account’s sessions, newest first.',
  id: 'SessionList',
});

/** A session of the signed-in account, as its account page lists it. */
export type Session = ReadonlyDeep<z.infer<typeof sessionSchema>>;

/** An invitation, as moderators list them. */
export const invitationSchema = z
  .object({
    createdAt: z.iso
      .datetime()
      .meta({ description: 'When it was made.', examples: [exampleTime] }),
    expiresAt: z.iso.datetime().meta({
      description: 'When it stops working, unless it was used before.',
      examples: ['2027-01-29T18:30:00Z'],
    }),
    id: idSchema.meta({
      description: "The invitation's id.",
      examples: [exampleId],
    }),
    inviter: publicNameSchema.optional().meta({
      description:
        'The public name of the account that made it. Missing for the first admin’s, which a command made, and once that account is deleted.',
      examples: ['Ada Example'],
    }),
    revokedAt: z.iso
      .datetime()
      .optional()
      .meta({
        description: 'When a moderator revoked it, if one did.',
        examples: ['2027-01-16T09:00:00Z'],
      }),
    role: roleSchema,
    usedAt: z.iso
      .datetime()
      .optional()
      .meta({
        description: 'When it made an account, if it has.',
        examples: ['2027-01-16T09:00:00Z'],
      }),
  })
  .meta({ description: 'An invitation to make an account.', id: 'Invitation' });

/** The body of `GET /v1/invitations`. */
export const invitationListSchema = listSchema(invitationSchema, {
  description: 'A page of the invitations, newest first.',
  id: 'InvitationList',
});

/** An invitation, as moderators list them. */
export type Invitation = ReadonlyDeep<z.infer<typeof invitationSchema>>;

/**
 * The body of `POST /v1/invitations`'s answer: the new invitation, with its
 * token, which the API never shows again.
 */
export const newInvitationSchema = z
  .object({
    expiresAt: z.iso.datetime().meta({
      description: 'When it stops working, unless it is used before.',
      examples: ['2027-01-29T18:30:00Z'],
    }),
    id: idSchema.meta({
      description: "The invitation's id.",
      examples: [exampleId],
    }),
    token: z.string().meta({
      description:
        'The secret the invitation’s link carries. Only a hash of it is kept, so it is shown once.',
      examples: ['q3VYxm2dTq1y7Wc0e8vYg5kR2hZp9sLwN4bXa6cJ1fE'],
    }),
  })
  .meta({ description: 'A new invitation.', id: 'NewInvitation' });

/**
 * The body of `PUT /v1/invitation`: an invitation's token, which this browser
 * brings to its first sign-in.
 */
export const invitationTokenSchema = z
  .strictObject({
    token: z
      .string()
      .min(1)
      .meta({
        description: 'The token from the invitation’s link.',
        examples: ['q3VYxm2dTq1y7Wc0e8vYg5kR2hZp9sLwN4bXa6cJ1fE'],
      }),
  })
  .meta({
    description: 'An invitation’s token.',
    id: 'InvitationToken',
  });

/** An account, as moderators list them. */
export const accountSummarySchema = z
  .object({
    createdAt: z.iso
      .datetime()
      .meta({ description: 'When it was made.', examples: [exampleTime] }),
    id: idSchema.meta({
      description: "The account's id.",
      examples: [exampleId],
    }),
    isSuspended: z.boolean().meta({
      description: 'Whether it is suspended, so it can’t sign in.',
      examples: [false],
    }),
    publicName: publicNameSchema.optional(),
    role: roleSchema,
  })
  .meta({
    description: 'An account, as moderators see it.',
    id: 'AccountSummary',
  });

/** The body of `GET /v1/accounts`. */
export const accountListSchema = listSchema(accountSummarySchema, {
  description: 'A page of the accounts, newest first.',
  id: 'AccountList',
});

/** An account, as moderators list them. */
export type AccountSummary = ReadonlyDeep<z.infer<typeof accountSummarySchema>>;

/** The body of `PUT /v1/accounts/{id}/role`. */
export const roleChangeSchema = z
  .strictObject({ role: roleSchema })
  .meta({ description: 'A new role for an account.', id: 'RoleChange' });

/** The body of `PUT /v1/accounts/{id}/suspension`. */
export const suspensionSchema = z
  .strictObject({
    reason: z
      .string()
      .min(1)
      .max(reasonMaxLength)
      .meta({
        description: 'Why the account is suspended, for moderators.',
        examples: [
          'Proposed the same unsourced credits after three rejections.',
        ],
      }),
  })
  .meta({ description: 'A suspension.', id: 'Suspension' });
