// Saving the project to a file and opening one in its place.

import { useRef } from 'preact/hooks'
import { exportProject, importProject } from '../../app/project.ts'
import { explainProjectFileProblem } from '../messages.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { saveFile } from './saveFile.ts'
import type { Notice } from './notice.ts'

type ProjectMenuProps = { readonly session: ProjectSession; readonly onNotice: (notice: Notice) => void }

export const ProjectMenu = ({ session, onNotice }: ProjectMenuProps) => {
  const picker = useRef<HTMLInputElement>(null)
  const exportToFile = async () => {
    saveFile({
      bytes: await exportProject({ store: session.store }),
      name: projectFileName(new Date()),
      type: 'application/zip',
    })
    onNotice({ type: 'info', text: 'Project exported.' })
  }
  const importFromFile = async (file: File) => {
    const fragments = session.project.library.length
    if (fragments > 0 && !confirm(`Replace this project (${String(fragments)} fragments) with ${file.name}?`)) return
    const imported = await importProject({ store: session.store, file: new Uint8Array(await file.arrayBuffer()) })
    if (imported.type === 'failed') {
      onNotice({ type: 'error', text: explainProjectFileProblem(imported.error) })
      return
    }
    session.replace(imported.value)
    onNotice({ type: 'info', text: `Opened ${file.name}.` })
  }
  return (
    <div class="project-menu" role="group" aria-label="Project">
      <span class="project-menu__label" aria-hidden="true">
        Project
      </span>
      <button
        type="button"
        class="button"
        title="Save the project to a .zip file"
        disabled={session.project.library.length === 0}
        onClick={() => {
          void exportToFile()
        }}
      >
        Export
      </button>
      <button type="button" class="button" title="Open a project file in place of this one" onClick={() => picker.current?.click()}>
        Open
      </button>
      <input
        ref={picker}
        type="file"
        accept=".zip,application/zip"
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file !== undefined) void importFromFile(file)
        }}
      />
    </div>
  )
}

const projectFileName = (date: Date): string => `stemloom-project-${date.toISOString().slice(0, 10)}.zip`
