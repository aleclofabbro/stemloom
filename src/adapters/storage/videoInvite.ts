// The invitation to the video: whether this device has already answered it.
// One word in localStorage, apart from the project and from the tips: "Show
// tips again" does not bring it back, the video stays under "?".

/** Still to be offered, or already answered: watched, declined, or passed by. */
export type VideoInvite = 'offered' | 'answered'

export type VideoInviteStorage = {
  readonly read: () => VideoInvite
  readonly answer: () => void
}

const itemName = 'stemloom.video-invite'

export const createVideoInvite = (storage: Pick<Storage, 'getItem' | 'setItem'>): VideoInviteStorage => ({
  read: () => videoInviteOf(storage.getItem(itemName)),
  answer: () => {
    storage.setItem(itemName, 'answered')
  },
})

/** What the stored text says: anything but the answer reads as an invitation still to make. */
export const videoInviteOf = (text: string | null): VideoInvite => (text === 'answered' ? 'answered' : 'offered')
