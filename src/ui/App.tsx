// The app shell: the project opens from this browser's storage, then the
// header, the library and the grid area share the page.

import { useMemo, useState } from 'preact/hooks'
import { DevFakeToggle } from './dev/DevFakeToggle.tsx'
import { initialFakeSetting } from './dev/devFake.ts'
import { useGenerator } from './generator.ts'
import { GridArea } from './grid/GridArea.tsx'
import { ApiKeyPanel } from './key/ApiKeyPanel.tsx'
import { useApiKey } from './key/useApiKey.ts'
import { LibraryPanel } from './library/LibraryPanel.tsx'
import { useOpenProject, type ProjectSession } from './project/useOpenProject.ts'
import { useStoragePersistence } from './project/useStoragePersistence.ts'
import { Footer } from './shell/Footer.tsx'
import { Header } from './shell/Header.tsx'
import { noNotice, type Notice } from './shell/notice.ts'
import { NoticeBar } from './shell/NoticeBar.tsx'
import { ProjectMenu } from './shell/ProjectMenu.tsx'
import { createTransport, TransportContext, useSpaceBarTransport } from './shell/transport.ts'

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
  return (
    <TransportContext.Provider value={transport}>
      <Header>
        {import.meta.env.DEV ? <DevFakeToggle setting={fake} onChange={setFake} /> : null}
        <ProjectMenu session={session} onNotice={setNotice} />
        <ApiKeyPanel apiKey={apiKey} />
      </Header>
      <NoticeBar
        notice={notice}
        onDismiss={() => {
          setNotice(noNotice)
        }}
      />
      <main class="workspace">
        <LibraryPanel session={session} generator={generator} onNotice={setNotice} />
        <GridArea session={session} onNotice={setNotice} />
      </main>
    </TransportContext.Provider>
  )
}
