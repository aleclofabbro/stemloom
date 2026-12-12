// The outcome of an operation that can fail in an expected way: the failure is
// a value, with its own discriminated union, never an exception.

export type Ok<T> = { readonly type: 'ok'; readonly value: T }
export type Failed<E> = { readonly type: 'failed'; readonly error: E }
export type Result<T, E> = Ok<T> | Failed<E>

export const ok = <T>(value: T): Ok<T> => ({ type: 'ok', value })

export const failed = <E>(error: E): Failed<E> => ({ type: 'failed', error })
