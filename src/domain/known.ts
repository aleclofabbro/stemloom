// What is known of a value, and who says so: declared by someone or something
// that knows (the user, the brief that asked for it, the file name), estimated
// by a reading that can be wrong (the length of the audio), or unknown. Every
// field of a fragment's metadata is one of these.

/** Who declared a value. "unrecorded": declared before sources were kept. */
export type DeclaredBy =
  | 'user'
  | 'brief'
  | 'file_name'
  | 'file_tags'
  | 'demo'
  /** Inherited from the fragment it was separated from. */
  | 'parent'
  /** Named by the stem separation itself, as the stem's instrument. */
  | 'separation'
  /** Taken from the grid a song was rendered from. */
  | 'grid'
  | 'unrecorded'

/** How a value was estimated. "api": what the generator says it made. */
export type EstimatedBy = 'duration' | 'api'

/** How far an estimate can be trusted: enough to show it, to use it, or neither. */
export type Confidence = 'low' | 'medium' | 'high'

export type Known<T> =
  | { readonly type: 'declared'; readonly value: T; readonly by: DeclaredBy }
  | { readonly type: 'estimated'; readonly value: T; readonly by: EstimatedBy; readonly confidence: Confidence }
  | { readonly type: 'unknown' }

export const unknown: Known<never> = { type: 'unknown' }

export type DeclaredInput<T> = { readonly value: T; readonly by: DeclaredBy }

export const declared = <T>({ value, by }: DeclaredInput<T>): Known<T> => ({ type: 'declared', value, by })

/** Declared when there is a value, unknown when there is none. */
export const declaredIfAny = <T>({ value, by }: { readonly value: T | undefined; readonly by: DeclaredBy }): Known<T> =>
  value === undefined ? unknown : declared({ value, by })

/** The value, declared or estimated; undefined when unknown. */
export const valueOf = <T>(known: Known<T>): T | undefined => (known.type === 'unknown' ? undefined : known.value)

/**
 * What a fragment separated from another knows from it: the same, declared
 * by the parent; an estimate stays the estimate it was.
 */
export const inherited = <T>(known: Known<T>): Known<T> => (known.type === 'declared' ? { ...known, by: 'parent' } : known)

export type DeclaredByCheck = { readonly known: Known<unknown>; readonly by: DeclaredBy }

/** True when the value was declared by this source. */
export const isDeclaredBy = ({ known, by }: DeclaredByCheck): boolean => known.type === 'declared' && known.by === by
