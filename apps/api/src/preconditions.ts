import type { ReadonlyDeep } from '@dubbddb/contracts';
import type { FastifyRequest } from 'fastify';
import { serializerCompiler } from 'fastify-type-provider-zod';
import type { z } from 'zod';

import { ProblemError } from './problems.ts';

/** A request, as far as its conditions go. */
interface ConditionalRequest {
  readonly headers: {
    readonly 'if-match'?: string | undefined;
    readonly 'if-none-match'?: string | undefined;
  };
}

/** What a condition names: whatever is there, or what has one of these tags. */
type Named = '*' | readonly string[];

/** What a write acts on, as the conditions on its request see it. */
interface Target {
  /** Whether it's there, which is all that `*` asks. */
  readonly exists: boolean;
  /**
   * Reads the `ETag` that a `GET` of it would send now, for a request that
   * names one. A target that answers no `GET` has none, so a tag never names
   * it.
   */
  readonly readTag?: () => Promise<string>;
}

/**
 * A list of entity tags, such as `"x", W/"y"`, some of whose elements may be
 * empty (RFC 9110, sections 5.6.1 and 8.8.3). A character can match in one way
 * alone, so no header takes long to read, however it's made.
 */
const entityTagList =
  /^[\t ,]*(?:(?:W\/)?"[\u{21}\u{23}-\u{7E}\u{80}-\u{FF}]*"[\t ]*(?:,[\t ,]*|$))*$/v;

/**
 * Holds a write to the conditions on its request (RFC 9110, section 13): throws
 * `412 precondition_failed` when `target`, as it is now, makes `If-Match` or
 * `If-None-Match` false, and `400 invalid_request` for one that can't be read.
 *
 * A route calls it once nothing else stands in the way of the write, right
 * before it acts, in the transaction that it acts in, with the target locked.
 * So of two clients that send the same tag, one writes, and the other, which
 * waits for the lock, finds that the tag has changed.
 */
export async function checkPreconditions(
  { headers }: ConditionalRequest,
  { exists, readTag }: Target,
): Promise<void> {
  const match = conditionIn('If-Match', headers['if-match']);
  const noneMatch = conditionIn('If-None-Match', headers['if-none-match']);
  const isTagNamed = [match, noneMatch].some((named) => Array.isArray(named));
  const current = { exists, tag: isTagNamed ? await readTag?.() : undefined };
  if (match !== undefined && !isNamed(match, current)) {
    throw failureOf('If-Match');
  }
  if (noneMatch !== undefined && isNamed(withoutWeakness(noneMatch), current)) {
    throw failureOf('If-None-Match');
  }
}

/**
 * The strong `ETag` of a response body: its SHA-256, in base64url. WebCrypto
 * hashes off the event loop, so a large body doesn't hold up other requests.
 */
export async function entityTagOf(body: Buffer | string): Promise<string> {
  const bytes =
    typeof body === 'string'
      ? new TextEncoder().encode(body)
      : new Uint8Array(body);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return `"${Buffer.from(digest).toString('base64url')}"`;
}

/**
 * Whether the `If-None-Match` of a read names `tag`, its body's, so the
 * client's copy is current. The comparison is weak, so `W/"x"` names `"x"`, and
 * `*` names any body (RFC 9110, section 13.1.2). A header that can't be read
 * names nothing, and the read answers in full.
 */
export function isNotModified(
  header: string | undefined,
  tag: string,
): boolean {
  const named = header === undefined ? undefined : namedIn(header);
  return (
    named !== undefined &&
    isNamed(withoutWeakness(named), { exists: true, tag })
  );
}

/**
 * The `ETag` that a `GET` of the path in `request` would send with `body`,
 * which `schema` describes: the tag of the same bytes, since the app's
 * serializer makes both.
 */
export async function tagOfRead<Schema extends z.ZodType>(
  { url }: Pick<FastifyRequest, 'url'>,
  schema: Schema,
  body: ReadonlyDeep<z.output<Schema>>,
): Promise<string> {
  const serialize = serializerCompiler({ method: 'GET', schema, url });
  return await entityTagOf(serialize(body));
}

/**
 * What the condition `name` names, or `undefined` when the request sets none.
 * One that can't be read is refused rather than ignored, since a client sends a
 * condition to keep a write from going ahead.
 */
function conditionIn(
  name: string,
  header: string | undefined,
): Named | undefined {
  if (header === undefined) {
    return undefined;
  }
  const named = namedIn(header);
  if (named === undefined) {
    throw new ProblemError(
      'invalid_request',
      `${name} takes * or a list of entity tags, each in double quotes.`,
    );
  }
  return named;
}

/** The problem of a request whose condition `name` is false. */
function failureOf(name: string): ProblemError {
  return new ProblemError(
    'precondition_failed',
    `${name} is false for the resource as it is now, so nothing changed.`,
  );
}

/**
 * Whether `named` names a target, whose tag is `tag` if it has one. The
 * comparison is strong: a weak tag is the same as no strong one, and the API's
 * are all strong.
 */
function isNamed(
  named: Named,
  {
    exists,
    tag,
  }: { readonly exists: boolean; readonly tag?: string | undefined },
): boolean {
  return named === '*' ? exists : tag !== undefined && named.includes(tag);
}

/**
 * What an `If-Match` or `If-None-Match` header names, or `undefined` when it's
 * neither `*` nor a list of entity tags.
 */
function namedIn(header: string): Named | undefined {
  if (header === '*') {
    return header;
  }
  return entityTagList.test(header)
    ? (header.match(/(?:W\/)?"[^"]*"/gv) ?? [])
    : undefined;
}

/**
 * `named` with each weak tag as its strong form, which makes a strong
 * comparison with it a weak one (RFC 9110, section 8.8.3.2).
 */
function withoutWeakness(named: Named): Named {
  return named === '*' ? named : named.map((tag) => tag.replace(/^W\//v, ''));
}
