// The submit of a brief form: why it is disabled, when it is.

import type { BriefProblem } from '../../domain/brief.ts'
import { needsKeyReason, type Generator } from '../generator.ts'
import { explainBriefProblem } from '../messages.ts'
import type { RequestState } from './requestState.ts'

type GenerateButtonProps = {
  readonly generator: Generator
  readonly problems: readonly BriefProblem[]
  readonly request: RequestState
  readonly label: string
}

export const GenerateButton = ({ generator, problems, request, label }: GenerateButtonProps) => {
  const blocker = blockerOf({ generator, problems, request })
  return (
    <div class="generate">
      <button type="submit" class="button button--primary" disabled={blocker !== undefined}>
        {label}
      </button>
      {blocker === undefined || request.type === 'running' ? null : <span class="hint">{blocker}</span>}
    </div>
  )
}

const blockerOf = ({ generator, problems, request }: Omit<GenerateButtonProps, 'label'>): string | undefined => {
  if (request.type === 'running') return 'Generating…'
  if (generator.type === 'needs_key') return needsKeyReason
  const [first] = problems
  return first === undefined ? undefined : explainBriefProblem(first)
}
