// Generating into the library from a guided brief: a music section or a Sound
// Effects loop. One request at a time per form, one variant per request.

import { useState } from 'preact/hooks'
import { needsKeyReason, type Generator } from '../generator.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { LoopBriefForm } from './LoopBriefForm.tsx'
import { SectionBriefForm } from './SectionBriefForm.tsx'

type CreatePanelProps = { readonly session: ProjectSession; readonly generator: Generator }

type Tab = 'section' | 'loop'

export const CreatePanel = ({ session, generator }: CreatePanelProps) => {
  const [tab, setTab] = useState<Tab>('section')
  return (
    <div class="create">
      <div class="tabs" role="tablist">
        <TabButton tab="section" current={tab} onSelect={setTab} label="Section" />
        <TabButton tab="loop" current={tab} onSelect={setTab} label="Loop" />
        <span class="create__source">{sourceText(generator)}</span>
      </div>
      {generator.type === 'needs_key' ? <p class="hint hint--warning">{needsKeyReason} Import and the library work without one.</p> : null}
      {/* Both stay mounted: switching tabs keeps what was typed and any request running. */}
      <div hidden={tab !== 'section'}>
        <SectionBriefForm session={session} generator={generator} />
      </div>
      <div hidden={tab !== 'loop'}>
        <LoopBriefForm session={session} generator={generator} />
      </div>
    </div>
  )
}

type TabButtonProps = {
  readonly tab: Tab
  readonly current: Tab
  readonly onSelect: (tab: Tab) => void
  readonly label: string
}

const TabButton = ({ tab, current, onSelect, label }: TabButtonProps) => (
  <button
    type="button"
    role="tab"
    class="tab"
    aria-selected={tab === current}
    onClick={() => {
      onSelect(tab)
    }}
  >
    {label}
  </button>
)

const sourceText = (generator: Generator): string => {
  if (generator.type === 'needs_key') return 'No key'
  return generator.source === 'fake' ? 'Fake generator' : 'ElevenLabs'
}
