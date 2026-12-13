// Undo and redo: a step back or forth is a fact like any other, appended to
// the log, so that a reload finds the project where it was left, and the log
// still tells everything that happened.

import { canRedo, canUndo, type Fact, type Project } from '../domain/facts.ts'
import { failed, ok, type Result } from '../domain/result.ts'
import type { AppPorts } from './ports.ts'

export type StepInput = { readonly ports: AppPorts; readonly project: Project }

export type StepProblem = { readonly type: 'nothing_to_undo' } | { readonly type: 'nothing_to_redo' }

export const undoStep = async ({ ports, project }: StepInput): Promise<Result<Fact, StepProblem>> => {
  if (!canUndo(project)) return failed({ type: 'nothing_to_undo' })
  return ok(await recorded({ ports, fact: { type: 'step_undone', at: ports.now() } }))
}

export const redoStep = async ({ ports, project }: StepInput): Promise<Result<Fact, StepProblem>> => {
  if (!canRedo(project)) return failed({ type: 'nothing_to_redo' })
  return ok(await recorded({ ports, fact: { type: 'step_redone', at: ports.now() } }))
}

const recorded = async ({ ports, fact }: { readonly ports: AppPorts; readonly fact: Fact }): Promise<Fact> => {
  await ports.store.appendFact(fact)
  return fact
}
