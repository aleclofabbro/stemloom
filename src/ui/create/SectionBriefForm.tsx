import { useState } from 'preact/hooks'
import { generateSection } from '../../app/generate.ts'
import { planSection, sectionBriefSecondsOf } from '../../domain/brief.ts'
import { formatSeconds } from '../format.ts'
import type { Generator } from '../generator.ts'
import type { ProjectSession } from '../project/useOpenProject.ts'
import { initialSectionForm, sectionBriefOf, type SectionForm } from './briefForm.ts'
import { GenerateButton } from './GenerateButton.tsx'
import { RequestStatus } from './RequestStatus.tsx'
import { idleRequest, type RequestState } from './requestState.ts'
import { KeyField, NumberField, TextField } from './fields.tsx'

// Whole bars that a section of 8 to 30 s can hold at common tempos.
const sectionBarChoices = [4, 6, 8, 12, 16] as const

type SectionBriefFormProps = { readonly session: ProjectSession; readonly generator: Generator }

export const SectionBriefForm = ({ session, generator }: SectionBriefFormProps) => {
  const [form, setForm] = useState<SectionForm>(initialSectionForm)
  const [request, setRequest] = useState<RequestState>(idleRequest)
  const brief = sectionBriefOf(form)
  const plan = planSection(brief)
  const seconds = sectionBriefSecondsOf(brief)
  /** The setter of one field. */
  const field =
    <K extends keyof SectionForm>(name: K) =>
    (value: SectionForm[K]) => {
      setForm((current) => ({ ...current, [name]: value }))
    }
  const submit = async () => {
    if (plan.type === 'failed' || generator.type !== 'ready') return
    setRequest({ type: 'running' })
    const result = await generateSection({ ports: session.ports, generation: generator.port, plan: plan.value })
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
      <TextField label="Style" placeholder="lo-fi hip hop, deep house…" value={form.style} onInput={field('style')} />
      <TextField
        label="Instruments"
        placeholder="dusty Rhodes, upright bass, brushed drums"
        value={form.instruments}
        onInput={field('instruments')}
      />
      <TextField label="Mood" placeholder="warm, nostalgic" value={form.mood} onInput={field('mood')} />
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
            {sectionBarChoices.map((bars) => (
              <option key={bars} value={String(bars)}>
                {bars}
              </option>
            ))}
          </select>
        </label>
      </div>
      {/* In bars like the grid, so it lands there whole; the seconds follow from the tempo. */}
      {seconds === undefined ? null : <p class="hint numeric">{formatSeconds(seconds)} · Music</p>}
      <label class="check">
        <input
          type="checkbox"
          checked={form.vocals}
          onChange={(event) => {
            field('vocals')(event.currentTarget.checked)
          }}
        />
        Vocals
      </label>
      {form.vocals ? (
        <>
          <TextField label="Language" value={form.language} onInput={field('language')} />
          <label class="field">
            <span class="field__label">Lyrics</span>
            <textarea
              class="input input--area"
              rows={4}
              value={form.lyrics}
              onInput={(event) => {
                field('lyrics')(event.currentTarget.value)
              }}
            />
          </label>
        </>
      ) : null}
      {plan.type === 'ok' ? (
        <details class="prompt-preview">
          <summary>Prompt</summary>
          <p>{plan.value.request.prompt}</p>
        </details>
      ) : null}
      <GenerateButton
        generator={generator}
        problems={plan.type === 'failed' ? plan.error : []}
        request={request}
        label="Generate section"
      />
      <RequestStatus
        state={request}
        runningText="Composing the section…"
        onUseSuggestion={(suggestion) => {
          // The suggestion describes the whole music: it becomes the style, the other fields step aside.
          setForm((current) => ({ ...current, style: suggestion, instruments: '', mood: '' }))
          setRequest(idleRequest)
        }}
      />
    </form>
  )
}
