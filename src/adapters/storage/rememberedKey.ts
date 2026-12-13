// The API key on this device, only when the user asks to remember it. By
// default the key lives in the page's memory and is gone with the tab.

export type RememberedKey = {
  readonly read: () => string | undefined
  readonly remember: (key: string) => void
  readonly forget: () => void
}

const itemName = 'stemloom.elevenlabs-api-key'

export const createRememberedKey = (storage: Storage): RememberedKey => ({
  read: () => storage.getItem(itemName) ?? undefined,
  remember: (key) => {
    storage.setItem(itemName, key)
  },
  forget: () => {
    storage.removeItem(itemName)
  },
})
