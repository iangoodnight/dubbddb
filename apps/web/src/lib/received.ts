import { z } from 'zod';

/**
 * What this page makes of a `T` that the API sends, which may be newer than the
 * page. An enum's value that the page doesn't know is `undefined`, and so is an
 * object of a kind that it doesn't know.
 */
export type Received<T> =
  | (IsUnion<Extract<T, object>> extends true ? undefined : never)
  | (IsUnion<Extract<T, string>> extends true ? undefined : never)
  | (T extends object ? { readonly [Key in keyof T]: Received<T[Key]> } : T);

// A union's members each take in less than the whole, and a type that isn't a
// union is its own whole. An enum with a single value passes for a literal
// here, so `Received` leaves out its `undefined`.
type IsUnion<T, Whole = T> = true extends (
  T extends unknown ? ([Whole] extends [T] ? false : true) : never
)
  ? true
  : false;

// What these ask for can't change within `/v1`: a member's type, its format,
// such as a UUID's, and what a literal means.
const fixedSchemas = [
  z.ZodBoolean,
  z.ZodLiteral,
  z.ZodNumber,
  z.ZodStringFormat,
] as const;

/**
 * Reads what `schema` describes from an API that may be newer than this page,
 * as the Compatibility section of the HTTP API conventions asks of a client. An
 * enum's value or a kind of object that `schema` doesn't list reads as
 * `undefined`. Text reads as it is, even past the length or the pattern that
 * `schema` holds it to, since the API can loosen both. Everything else that
 * `schema` asks still holds.
 */
export function received<Output>(
  schema: z.ZodType<Output>,
): z.ZodType<Received<Output>>;
export function received(schema: z.core.$ZodType): z.ZodType;
export function received(schema: z.core.$ZodType): z.ZodType {
  if (schema instanceof z.ZodEnum) {
    return z.string().transform((value) => schema.safeParse(value).data);
  }
  if (schema instanceof z.ZodString) {
    return z.string();
  }
  if (schema instanceof z.ZodObject) {
    const shape: Readonly<Record<string, z.core.$ZodType>> = schema.shape;
    const members = Object.entries(shape).map(
      ([name, member]) => [name, received(member)] as const,
    );
    return schema.clone({ ...schema.def, shape: Object.fromEntries(members) });
  }
  if (schema instanceof z.ZodArray) {
    return schema.clone({ ...schema.def, element: received(schema.element) });
  }
  if (schema instanceof z.ZodOptional) {
    return received(schema.unwrap()).optional();
  }
  if (schema instanceof z.ZodDiscriminatedUnion) {
    return receivedUnion(schema);
  }
  if (
    schema instanceof z.ZodType &&
    fixedSchemas.some((fixed) => schema instanceof fixed)
  ) {
    return schema;
  }
  // Left as it is, it could hold an enum that still fails on a new value.
  throw new TypeError(
    `received() can't read a schema of the type ${schema._zod.def.type} yet.`,
  );
}

/** Whether `schema` lists no object of the kind `kind`. */
function isNewer(schema: z.ZodDiscriminatedUnion, kind: string): boolean {
  const { error } = schema.safeParse({ [schema.def.discriminator]: kind });
  return (error?.issues ?? []).some(
    (issue) =>
      issue.code === 'invalid_union' && issue.discriminator !== undefined,
  );
}

function receivedUnion(schema: z.ZodDiscriminatedUnion): z.ZodType {
  const known = schema.clone({
    ...schema.def,
    options: schema.def.options.map((option) => received(option)),
  });
  const kind = z.string().refine((value) => isNewer(schema, value));
  const newer = z
    .object({ [schema.def.discriminator]: kind })
    .transform(() => undefined);
  return z.union([known, newer]);
}
