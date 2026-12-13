// Running a few slow jobs at a time: the others wait their turn, in order.

export type LimitConcurrencyInput<I, O> = {
  readonly run: (input: I) => Promise<O>
  /** How many run at once. */
  readonly limit: number
}

export const limitConcurrency = <I, O>({ run, limit }: LimitConcurrencyInput<I, O>): ((input: I) => Promise<O>) => {
  const waiting: (() => void)[] = []
  let running = 0
  // A job that ends hands its place to the first one waiting, if any.
  const release = () => {
    const next = waiting.shift()
    if (next === undefined) running--
    else next()
  }
  const turn = (): Promise<void> => {
    if (running < limit) {
      running++
      return Promise.resolve()
    }
    return new Promise((resolve) => {
      waiting.push(resolve)
    })
  }
  return (input) =>
    turn()
      .then(() => run(input))
      .finally(release)
}
