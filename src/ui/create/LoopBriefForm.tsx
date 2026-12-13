import { useState } from 'preact/hooks'
import { generateLoop } from '../../app/generate.ts'
import { planLoop } from '../../domain/brief.ts'
import { loopBarCounts } from '../../domain/bpm.ts'
import type { Generator } from '../generator.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { initialLoopForm, loopBriefOf, type LoopForm } from './briefForm.ts'
import { KeyField, NumberField, TextField } from './fields.tsx'
import { GenerateButton } from './GenerateButton.tsx'
import { RequestStatus } from './RequestStatus.tsx'
import { idleRequest, type RequestState } from './requestState.ts'

type LoopBriefFormProps = { readonly session: ProjectSession; readonly generator: Generator }

export const LoopBriefForm = ({ session, generator }: LoopBriefFormProps) => {
  const [form, setForm] = useState<LoopForm>(initialLoopForm)
  const [request, setRequest] = useState<RequestState>(idleRequest)
  const plan = planLoop(loopBriefOf(form))
  /** The setter of one field. */
  const field =
    <K extends keyof LoopForm>(name: K) =>
    (value: LoopForm[K]) => {
      setForm((current) => ({ ...current, [name]: value }))
    }
  const submit = async () => {
    if (plan.type === 'failed' || generator.type !== 'ready') return
    setRequest({ type: 'running' })
    const result = await generateLoop({ ports: session.ports, generation: generator.port, plan: plan.value })
    if (result.type === 'failed') {
      setRequest(result)
      return
    }
    session.record([result.value])
    setRequest({ type: 'done', message: `Added “${plan.value.name}” to the library.` })
  }
  return (
    <form
      class="brief"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <TextField
        label="Sound"
        placeholder="tight boom-bap drums, dry"
        value={form.description}
        onInput={field('description')}
      />
      <div class="brief__row">
        <NumberField label="BPM" value={form.bpm} onInput={field('bpm')} />
        <KeyField value={form.key} onChange={field('key')} />
        <label class="field">
          <span class="field__label">Bars</span>
          <select
            class="input numeric"
            value={form.bars}
            onChange={(event) => {
              field('bars')(event.currentTarget.value)
            }}
          >
            {loopBarCounts.map((bars) => (
              <option key={bars} value={String(bars)}>
                {bars}
              </option>
            ))}
          </select>
        </label>
      </div>
      {plan.type === 'ok' ? (
        <p class="hint numeric">
          {plan.value.request.durationSeconds} s · Sound Effects with loop on
        </p>
      ) : null}
      <GenerateButton
        generator={generator}
        problems={plan.type === 'failed' ? plan.error : []}
        request={request}
        label="Generate loop"
      />
      <RequestStatus
        state={request}
        runningText="Generating the loop…"
        onUseSuggestion={(suggestion) => {
          setForm((current) => ({ ...current, description: suggestion }))
          setRequest(idleRequest)
        }}
      />
    </form>
  )
}
