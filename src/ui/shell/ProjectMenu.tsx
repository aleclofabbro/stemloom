// The project as a whole: a new song, saving the project to a file, opening
// one in its place. A new song can be undone, so it asks nothing; opening a
// file cannot, so it asks, once the file is known to open. On a narrow screen
// the three sit behind one button.

import { useRef } from 'preact/hooks'
import { exportProject, openProject, readProject } from '../../app/project.ts'
import { replaceSong } from '../../app/replaceSong.ts'
import type { ProjectContents } from '../../adapters/storage/projectContents.ts'
import { emptyGrid, isEmptyGrid } from '../../domain/grid.ts'
import { explainProjectFileProblem } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import type { Steps } from '../steps/useSteps.ts'
import { Menu, type MenuAction } from './Menu.tsx'
import { saveFile } from './saveFile.ts'
import type { Notice } from './notice.ts'
import { narrowScreen, useMediaQuery } from './useMediaQuery.ts'

type ProjectMenuProps = {
  readonly session: ProjectSession
  readonly steps: Steps
  readonly onNotice: (notice: Notice) => void
}

export const ProjectMenu = ({ session, steps, onNotice }: ProjectMenuProps) => {
  const picker = useRef<HTMLInputElement>(null)
  const narrow = useMediaQuery(narrowScreen)
  const { library, song } = session.project

  const startNewSong = async () => {
    session.record(await replaceSong({ ports: session.ports, song, next: emptyGrid }))
    onNotice({ type: 'info', text: 'New song: the library is as it was.', action: { label: 'Undo', run: steps.undo } })
  }
  const exportToFile = async () => {
    saveFile({
      bytes: await exportProject({ store: session.store }),
      name: projectFileName(new Date()),
      type: 'application/zip',
    })
    onNotice({ type: 'info', text: 'Project exported.' })
  }
  const open = async ({ contents, fileName }: { readonly contents: ProjectContents; readonly fileName: string }) => {
    session.replace(await openProject({ store: session.store, contents }))
    onNotice({ type: 'info', text: `Opened ${fileName}.` })
  }
  // The file is read through first: the question is asked only of a project that will open.
  const openFromFile = async (file: File) => {
    const read = readProject({ file: new Uint8Array(await file.arrayBuffer()) })
    if (read.type === 'failed') {
      onNotice({ type: 'error', text: explainProjectFileProblem(read.error) })
      return
    }
    const replace = () => void open({ contents: read.value, fileName: file.name })
    if (library.length === 0 && isEmptyGrid(song)) replace()
    else
      onNotice({
        type: 'question',
        text: `Replace this project (${countOf(library.length)}) with ${file.name}? This cannot be undone.`,
        yes: { label: 'Replace', run: replace },
        no: 'Keep it',
      })
  }

  const items: readonly MenuAction[] = [
    {
      label: 'New song',
      title: 'Empty the song and start again; the library stays',
      disabled: isEmptyGrid(song),
      onSelect: () => void startNewSong(),
    },
    {
      label: 'Export',
      title: 'Save the project to a .zip file',
      disabled: library.length === 0,
      onSelect: () => void exportToFile(),
    },
    { label: 'Open', title: 'Open a project file in place of this one', onSelect: () => picker.current?.click() },
  ]
  return (
    <div class="project-menu" role="group" aria-label="Project">
      {narrow ? (
        <Menu label="Project" items={items} />
      ) : (
        <>
          <span class="project-menu__label" aria-hidden="true">
            Project
          </span>
          {items.map((item) => (
            <button key={item.label} type="button" class="button" title={item.title} disabled={item.disabled} onClick={item.onSelect}>
              {item.label}
            </button>
          ))}
        </>
      )}
      <input
        ref={picker}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file !== undefined) void openFromFile(file)
        }}
      />
    </div>
  )
}

const countOf = (fragments: number): string => `${String(fragments)} ${fragments === 1 ? 'fragment' : 'fragments'}`

const projectFileName = (date: Date): string => `stemloom-project-${date.toISOString().slice(0, 10)}.zip`
