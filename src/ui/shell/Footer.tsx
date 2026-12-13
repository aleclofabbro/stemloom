import type { StoragePersistence } from '../project/useStoragePersistence.ts'

type FooterProps = { readonly persistence: StoragePersistence }

export const Footer = ({ persistence }: FooterProps) => (
  <footer class="footer">
    <span>Built on the ElevenLabs Music API</span>
    <span class="footer__storage">{storageText(persistence)}</span>
  </footer>
)

const storageText = (persistence: StoragePersistence): string => {
  switch (persistence.type) {
    case 'asking':
      return ''
    case 'persistent':
      return 'Project kept in this browser'
    case 'best_effort':
      return 'This browser may clear the project: export it to keep a copy'
    case 'unsupported':
      return 'Export the project to keep a copy'
  }
}
