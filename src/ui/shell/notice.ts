// A one-line message about what just happened: the outcome of an import, an
// export, an edit that was refused; with the way back, when what happened
// took something away. Good news leaves by itself; a problem stays until it
// is dismissed or put right; a question waits for its answer. It is the one
// place the app asks before doing what cannot be undone.

/** What can be done about a notice, as a button in it. */
export type NoticeAction = { readonly label: string; readonly run: () => void }

export type Notice =
  | { readonly type: 'none' }
  | { readonly type: 'info'; readonly text: string; readonly action?: NoticeAction | undefined }
  | { readonly type: 'error'; readonly text: string }
  /** Before something that cannot be undone: `yes` does it, `no` names the way out. */
  | { readonly type: 'question'; readonly text: string; readonly yes: NoticeAction; readonly no: string }

export const noNotice: Notice = { type: 'none' }

// Time to notice it, then time to read it, within bounds.
const baseMilliseconds = 3000
const millisecondsPerCharacter = 55
const longestMilliseconds = 12000
// A way back is worth more time than news: long enough to see what went and reach for the button.
const withActionMilliseconds = 9000

/** How long a notice stays before it leaves by itself; undefined when it waits to be dismissed or answered. */
export const noticeLifetime = (notice: Notice): number | undefined => {
  if (notice.type !== 'info') return undefined
  const toRead = Math.min(longestMilliseconds, baseMilliseconds + notice.text.length * millisecondsPerCharacter)
  return notice.action === undefined ? toRead : Math.max(toRead, withActionMilliseconds)
}
