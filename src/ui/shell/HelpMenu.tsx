// "?" in the header: the video, the tips once more, and the user guide.

import { useTips } from '../tips/useTips.ts'
import { useVideo } from '../video/useVideo.ts'
import { Menu } from './Menu.tsx'

/** The guide lives beside the code: read on GitHub, in a tab of its own. */
export const guideUrl = 'https://github.com/aleclofabbro/stemloom/blob/main/docs/guide.md'

export const HelpMenu = () => {
  const tips = useTips()
  const video = useVideo()
  return (
    <Menu
      label="Help"
      opener="?"
      items={[
        {
          label: 'Watch the video',
          title: 'stemloom in two minutes (1:50): opens here, and plays from YouTube when you press play',
          onSelect: () => {
            video.open('poster')
          },
        },
        {
          label: 'Show tips again',
          title: 'Each tip shows once, at its moment: this brings them all back',
          onSelect: tips.showAgain,
        },
        { label: 'User guide', title: 'Opens in a new tab', href: guideUrl },
      ]}
    />
  )
}
