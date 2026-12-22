/**
 * `T` with every property and element read-only, however deep it sits:
 * objects, arrays, and tuples are mapped with `readonly`, and functions keep
 * their type. The types read from the contracts' schemas take this form, so a
 * value that the API sends, or that a page receives, can't be changed in place.
 */
export type ReadonlyDeep<T> = T extends (...parameters: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [Key in keyof T]: ReadonlyDeep<T[Key]> }
    : T;
