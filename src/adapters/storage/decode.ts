// Reading untrusted JSON into typed values: a decoder checks a value and, when
// it is wrong, says where and what was expected. Small on purpose: just what
// the saved facts need.

import { failed, ok, type Result } from '../../domain/result.ts'

export type DecodeProblem = { readonly path: readonly (string | number)[]; readonly expected: string }

export type Decoder<T> = (value: unknown) => Result<T, DecodeProblem>

export type Decoded<D> = D extends Decoder<infer T> ? T : never

const expected = (what: string) => failed<DecodeProblem>({ path: [], expected: what })

export const string: Decoder<string> = (value) => (typeof value === 'string' ? ok(value) : expected('a string'))

export const number: Decoder<number> = (value) =>
  typeof value === 'number' && Number.isFinite(value) ? ok(value) : expected('a finite number')

export const boolean: Decoder<boolean> = (value) => (typeof value === 'boolean' ? ok(value) : expected('true or false'))

export const literal =
  <const L extends string | number>(...values: readonly L[]): Decoder<L> =>
  (value) => {
    const found = values.find((each) => each === value)
    return found === undefined ? expected(`one of ${values.join(', ')}`) : ok(found)
  }

/** Absent or null reads as undefined: JSON drops undefined fields. */
export const optional =
  <T>(decode: Decoder<T>): Decoder<T | undefined> =>
  (value) =>
    value === undefined || value === null ? ok(undefined) : decode(value)

/** Absent or null reads as the fallback: a field added after older facts were written. */
export const withDefault =
  <T>({ decode, fallback }: { readonly decode: Decoder<T>; readonly fallback: T }): Decoder<T> =>
  (value) =>
    value === undefined || value === null ? ok(fallback) : decode(value)

export type MappedInput<A, B> = { readonly decode: Decoder<A>; readonly to: (value: A) => B }

/** The value decoded, then turned into another: an older shape read into today's. */
export const mapped =
  <A, B>({ decode, to }: MappedInput<A, B>): Decoder<B> =>
  (value) => {
    const decoded = decode(value)
    return decoded.type === 'ok' ? ok(to(decoded.value)) : decoded
  }

/**
 * The first of the decoders that reads the value: today's shape first, then
 * older ones. When none does, the problem is the first one's: what is
 * expected now.
 */
export const oneOf =
  <T>(first: Decoder<T>, ...others: readonly Decoder<T>[]): Decoder<T> =>
  (value) => {
    const tried = first(value)
    if (tried.type === 'ok') return tried
    const read = others.map((decode) => decode(value)).find((result) => result.type === 'ok')
    return read ?? tried
  }

export const array =
  <T>(decodeItem: Decoder<T>): Decoder<readonly T[]> =>
  (value) =>
    Array.isArray(value)
      ? allOk(value.map((item: unknown, index) => within({ key: index, result: decodeItem(item) })))
      : expected('an array')

type Shape = Readonly<Record<string, Decoder<unknown>>>

type ObjectOf<S extends Shape> = { readonly [K in keyof S]: Decoded<S[K]> }

export const object =
  <S extends Shape>(shape: S): Decoder<ObjectOf<S>> =>
  (value) => {
    if (!isRecord(value)) return expected('an object')
    const fields = allOk(
      Object.entries(shape).map(([key, decode]) => {
        const field = within({ key, result: decode(value[key]) })
        return field.type === 'ok' ? ok([key, field.value] as const) : field
      }),
    )
    return fields.type === 'ok' ? ok(Object.fromEntries(fields.value) as ObjectOf<S>) : fields
  }

/** Some of the fields of a shape: an absent or null one is left out, not read as undefined. */
export const partial =
  <S extends Shape>(shape: S): Decoder<Partial<ObjectOf<S>>> =>
  (value) => {
    if (!isRecord(value)) return expected('an object')
    const present = Object.entries(shape).filter(([key]) => value[key] !== undefined && value[key] !== null)
    const fields = allOk(
      present.map(([key, decode]) => {
        const field = within({ key, result: decode(value[key]) })
        return field.type === 'ok' ? ok([key, field.value] as const) : field
      }),
    )
    return fields.type === 'ok' ? ok(Object.fromEntries(fields.value) as Partial<ObjectOf<S>>) : fields
  }

type Variants = Readonly<Record<string, Decoder<unknown>>>

type TaggedOf<V extends Variants> = { [K in keyof V]: { readonly type: K } & Decoded<V[K]> }[keyof V]

/** A discriminated union on `type`: the variant named by the tag decodes the rest. */
export const tagged =
  <V extends Variants>(variants: V): Decoder<TaggedOf<V>> =>
  (value) => {
    if (!isRecord(value)) return expected('an object')
    const tag = value['type']
    const decode = typeof tag === 'string' && Object.hasOwn(variants, tag) ? variants[tag] : undefined
    if (decode === undefined)
      return within({ key: 'type', result: expected(`one of ${Object.keys(variants).join(', ')}`) })
    const decoded = decode(value)
    return decoded.type === 'ok' ? ok({ ...(decoded.value as object), type: tag } as TaggedOf<V>) : decoded
  }

const isRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

type WithinInput<T> = { readonly key: string | number; readonly result: Result<T, DecodeProblem> }

const within = <T>({ key, result }: WithinInput<T>): Result<T, DecodeProblem> =>
  result.type === 'ok' ? result : failed({ ...result.error, path: [key, ...result.error.path] })

const allOk = <T, E>(results: readonly Result<T, E>[]): Result<readonly T[], E> => {
  const failure = results.find((result) => result.type === 'failed')
  if (failure?.type === 'failed') return failure
  return ok(results.flatMap((result) => (result.type === 'ok' ? [result.value] : [])))
}

/** "facts[3].edit.path" */
export const describePath = (path: DecodeProblem['path']): string =>
  path.reduce<string>((text, key) => {
    if (typeof key === 'number') return `${text}[${String(key)}]`
    return text === '' ? key : `${text}.${key}`
  }, '')
