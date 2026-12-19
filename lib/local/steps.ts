/**
 * What each running generation is doing, for the browser ("Waiting for the
 * GPU (1 ahead)", "Sampling 3/8"). In memory: the worker and the API share
 * one process, and a restart simply starts reporting again.
 */
const globalForSteps = globalThis as { __steps?: Map<string, string> }
const steps = (globalForSteps.__steps ??= new Map())

export function setStep(id: string, step: string) {
  steps.set(id, step)
}

export function clearStep(id: string) {
  steps.delete(id)
}

export function getStep(id: string): string | undefined {
  return steps.get(id)
}
