// A one-line message under the header: the outcome of an import or an export.

export type Notice =
  | { readonly type: 'none' }
  | { readonly type: 'info'; readonly text: string }
  | { readonly type: 'error'; readonly text: string }

export const noNotice: Notice = { type: 'none' }
