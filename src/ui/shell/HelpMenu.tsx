// "?" in the header: the tips once more, and the user guide.

import { useTips } from '../tips/useTips.ts'
import { Menu } from './Menu.tsx'

/** The guide lives beside the code: read on GitHub, in a tab of its own. */
export const guideUrl = 'https://github.com/aleclofabbro/stemloom/blob/main/docs/guide.md'

export const HelpMenu = () => {
  const tips = useTips()
  return (
    <Menu
      label="Help"
      opener="?"
      items={[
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
