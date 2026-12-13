// A one-line message about what just happened: the outcome of an import, an
// export, an edit that was refused. Good news leaves by itself; a problem
// stays until it is dismissed or put right.

export type Notice =
  | { readonly type: 'none' }
  | { readonly type: 'info'; readonly text: string }
  | { readonly type: 'error'; readonly text: string }

export const noNotice: Notice = { type: 'none' }

// Time to notice it, then time to read it, within bounds.
const baseMilliseconds = 3000
const millisecondsPerCharacter = 55
const longestMilliseconds = 12000

/** How long a notice stays before it leaves by itself; undefined when it waits to be dismissed. */
export const noticeLifetime = (notice: Notice): number | undefined =>
  notice.type === 'info'
    ? Math.min(longestMilliseconds, baseMilliseconds + notice.text.length * millisecondsPerCharacter)
    : undefined
