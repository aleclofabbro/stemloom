// The app shell: the project opens from this browser's storage, then the
// header, the library and the grid area share the page.

import { useMemo, useState } from 'preact/hooks'
import { DevFakeToggle } from './dev/DevFakeToggle.tsx'
import { initialFakeSetting } from './dev/devFake.ts'
import { useGenerator } from './generator.ts'
import { GridArea } from './grid/GridArea.tsx'
import { ApiKeyPanel } from './key/ApiKeyPanel.tsx'
import { useApiKey } from './key/useApiKey.ts'
import { emptyFilterForm } from './library/filterForm.ts'
import { LibraryPanel } from './library/LibraryPanel.tsx'
import { placingNothing, type Placing } from './placing.ts'
import { useOpenProject, type ProjectSession } from './project/useOpenProject.ts'
import { useStoragePersistence } from './project/useStoragePersistence.ts'
import { Footer } from './shell/Footer.tsx'
import { Header } from './shell/Header.tsx'
import { HelpMenu } from './shell/HelpMenu.tsx'
import { noNotice, type Notice } from './shell/notice.ts'
import { NoticeBar } from './shell/NoticeBar.tsx'
import { ProjectMenu } from './shell/ProjectMenu.tsx'
import { createTransport, TransportContext, useSpaceBarTransport } from './shell/transport.ts'
import { StepButtons } from './steps/StepButtons.tsx'
import { useSteps } from './steps/useSteps.ts'
import { TipsContext, useTipsState } from './tips/useTips.ts'
import { VideoContext, useVideoState } from './video/useVideo.ts'
import { VideoDialog } from './video/VideoDialog.tsx'

export const App = () => {
  const opening = useOpenProject()
  const persistence = useStoragePersistence()
  return (
    <div class="app">
      {opening.type === 'open' ? (
        <Workspace session={opening.session} />
      ) : (
        <div class="opening">
          {opening.type === 'opening' ? <p>Opening the project…</p> : <p role="alert">{opening.message}</p>}
        </div>
      )}
      <Footer persistence={persistence} />
    </div>
  )
}

const Workspace = ({ session }: { readonly session: ProjectSession }) => {
  const apiKey = useApiKey()
  const [fake, setFake] = useState(initialFakeSetting)
  const generator = useGenerator({ apiKey: apiKey.state, fake })
  const [notice, setNotice] = useState<Notice>(noNotice)
  const transport = useMemo(createTransport, [])
  useSpaceBarTransport(transport)
  const steps = useSteps({ session, onNotice: setNotice })
  // A loop on its way to a cell: picked in the library or in the grid, put down in the other.
  const [placing, setPlacing] = useState<Placing>(placingNothing)
  // One filter for the library and for Compose: what the library shows is what a song is composed from.
  const [filterForm, setFilterForm] = useState(emptyFilterForm)
  const tips = useTipsState()
  const video = useVideoState()
  return (
    <VideoContext.Provider value={video}>
    <TipsContext.Provider value={tips}>
      <TransportContext.Provider value={transport}>
        <Header>
          {import.meta.env.DEV ? <DevFakeToggle setting={fake} onChange={setFake} /> : null}
          <StepButtons steps={steps} />
          <ProjectMenu session={session} steps={steps} onNotice={setNotice} />
          <ApiKeyPanel apiKey={apiKey} />
          <HelpMenu />
        </Header>
        <main class="workspace">
          <LibraryPanel
            session={session}
            generator={generator}
            placing={placing}
            onPlacing={setPlacing}
            onNotice={setNotice}
            onUndo={steps.undo}
            filterForm={filterForm}
            onFilterForm={setFilterForm}
          />
          <GridArea
            session={session}
            generator={generator}
            steps={steps}
            placing={placing}
            onPlacing={setPlacing}
            onNotice={setNotice}
            filterForm={filterForm}
            onFilterForm={setFilterForm}
          />
        </main>
        <NoticeBar
          notice={notice}
          onDismiss={() => {
            setNotice(noNotice)
          }}
        />
        <VideoDialog />
      </TransportContext.Provider>
    </TipsContext.Provider>
    </VideoContext.Provider>
  )
}
