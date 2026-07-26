import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { applyOutcome, current, initial, reduce, type Session } from './session'
import * as entry from './entry'
import { some } from './option'
import { parseRational, toExact } from './rational'
import { DIGITS, EXPONENTS, isDigit, type Key, type Operator } from './key'
import type { Outcome } from './outcome'
import type { components } from '../api/schema'

type Calculation = components['schemas']['BinaryOperation']

type Run = {
  readonly session: Session
  readonly sent: readonly Calculation[]
  readonly answered: number
}

const START: Run = { session: initial, sent: [], answered: 0 }

/**
 * The keypad driven with the answers a service might give, taken in turn. Nothing here
 * evaluates anything: what the fold claims is which calculations it sends and what state
 * it lands in, and generated answers reach further than a stand-in calculator would —
 * a result no arithmetic over these keys could have produced, or a failure arriving in
 * the middle of a chain. Whether the service answers as the calculator expects is the
 * integration suite's claim, made against the service.
 */
const driven = (answers: readonly Outcome[]) => {
  const answer = (nth: number): Outcome => {
    const given = answers[nth % answers.length]
    if (given === undefined) throw new Error('driven with no answer to give')
    return given
  }

  const press = (run: Run, key: Key): Run => {
    const step = reduce(run.session, key)
    if (step.command.run === 'none') return { ...run, session: step.session }
    return {
      session: applyOutcome(step.session, answer(run.answered)),
      sent: [...run.sent, step.command.calculation],
      answered: run.answered + 1,
    }
  }

  return { press, fold: (keys: readonly Key[]): Run => keys.reduce(press, START) }
}

/** For a sequence that must not reach the port — asking for an answer throws. */
const UNANSWERED: readonly Outcome[] = []

const digits = fc.constantFrom(...DIGITS)
const operators = fc.constantFrom<Operator[]>('add', 'subtract', 'multiply', 'divide', 'power')

/**
 * The whole alphabet, every mode's keys together (ADR 13). The fold answers for all of
 * them whatever mode is showing, so its laws are stated over the alphabet rather than
 * over the subset one keypad happens to offer.
 */
const keys: fc.Arbitrary<Key> = fc.oneof(
  digits.map((digit) => ({ press: 'digit', digit }) as const),
  operators.map((operator) => ({ press: 'operator', operator }) as const),
  fc.constantFrom(...EXPONENTS).map((exponent) => ({ press: 'raise', exponent }) as const),
  fc.constantFrom<Key[]>(
    { press: 'point' },
    { press: 'equals' },
    { press: 'percent' },
    { press: 'negate' },
    { press: 'backspace' },
    { press: 'clear' },
  ),
)

/** Results in the spelling the endpoint sends — lowest terms. */
const successes: fc.Arbitrary<Extract<Outcome, { ok: true }>> = fc
  .tuple(fc.bigInt({ min: -1_000_000n, max: 1_000_000n }), fc.bigInt({ min: 1n, max: 1_000_000n }))
  .map(([numerator, denominator]) => {
    const value = parseRational(`${numerator}/${denominator}`)
    if (!value.some) throw new Error('an unspellable result')
    return { ok: true, result: toExact(value.value) }
  })

/** Those, and both ways an answer can fail to be one. */
const outcomes: fc.Arbitrary<Outcome> = fc.oneof(
  { weight: 8, arbitrary: successes },
  {
    weight: 1,
    arbitrary: fc.constant<Outcome>({
      ok: false,
      error: { code: 'DIVISION_BY_ZERO', message: 'division by zero' },
    }),
  },
  {
    weight: 1,
    arbitrary: fc.constant<Outcome>({
      ok: false,
      error: { code: 'UNREACHABLE', message: 'the calculator service could not be reached' },
    }),
  },
)

const answers = fc.array(outcomes, { minLength: 1, maxLength: 20 })

const typed = (text: string): readonly Key[] =>
  Array.from(text).map((character) => {
    if (!isDigit(character)) throw new Error(`not a digit to type: ${character}`)
    return { press: 'digit', digit: character }
  })

/**
 * A chain of +, −, × over whole numbers keeps its operands whole, so a single trivial
 * evaluator can both answer the fold and predict the end result. Because that same
 * arithmetic sits on both sides it cancels: what is left under test is that the fold
 * assembles each calculation and carries each answer into the next, left to right. The
 * real arithmetic is the service's, and it is proven against the service — never here.
 */
type Chainable = Exclude<Operator, 'divide' | 'power'>

const applyInt = (left: bigint, operator: Chainable, right: bigint): bigint => {
  switch (operator) {
    case 'add':
      return left + right
    case 'subtract':
      return left - right
    case 'multiply':
      return left * right
  }
}

const chainAnswer = ({ operator, left, right }: Calculation): Outcome => {
  if (operator === 'divide' || operator === 'power') {
    throw new Error(`the integer chain never ${operator}s`)
  }
  return { ok: true, result: `${applyInt(BigInt(left), operator, BigInt(right))}` }
}

const foldChain = (keys: readonly Key[]): Session =>
  keys.reduce((session, key) => {
    const step = reduce(session, key)
    return step.command.run === 'none'
      ? step.session
      : applyOutcome(step.session, chainAnswer(step.command.calculation))
  }, initial)

const chainable = fc.constantFrom<Chainable[]>('add', 'subtract', 'multiply')
const whole = fc.integer({ min: 0, max: 999 })

describe('the session as a fold over keypresses', () => {
  // parseRational is the operand predicate on this side. It is held to the operand
  // grammar by its own tests in rational.test.ts; the operator and the kind need no
  // assertion at all, since both are the generated contract types and a calculation
  // carrying anything else would not compile.
  it('only ever sends the contract a calculation it admits', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 60 }), answers, (pressed, given) => {
        const run = driven(given).fold(pressed)
        for (const calculation of run.sent) {
          expect(parseRational(calculation.left).some).toBe(true)
          expect(parseRational(calculation.right).some).toBe(true)
        }
        expect(parseRational(current(run.session)).some).toBe(true)
      }),
    )
  })

  it('takes no more than one operator between numbers', () => {
    fc.assert(
      fc.property(
        fc.array(keys, { maxLength: 40 }),
        answers,
        operators,
        operators,
        (pressed, given, first, second) => {
          const { press, fold } = driven(given)
          const before = fold(pressed)
          const once = press(before, { press: 'operator', operator: first })
          const twice = press(once, { press: 'operator', operator: second })
          expect(twice.sent.length - before.sent.length).toBeLessThanOrEqual(1)
        },
      ),
    )
  })

  it('is cleared to its beginning by AC, whatever came before', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 60 }), answers, (pressed, given) => {
        expect(driven(given).fold([...pressed, { press: 'clear' }]).session).toEqual(initial)
      }),
    )
  })

  // Any operator leads, over whatever the display is showing — the starting zero, or
  // the −0 a sign flip makes of it. A leading minus needs no special case: it is the
  // ordinary meaning of 0 − n that makes the first number negative, which is a claim
  // about arithmetic and so is made against the service.
  it('takes any operator first, over the leading zero it is showing, without sending', () => {
    fc.assert(
      fc.property(operators, (operator) => {
        const led = driven(UNANSWERED).fold([{ press: 'operator', operator }])
        expect(led.session.pending).toEqual(
          some({ left: '0', operator, restore: { showing: 'fresh' } }),
        )
        expect(led.sent).toEqual([])

        const flipped = driven(UNANSWERED).fold([{ press: 'negate' }, { press: 'operator', operator }])
        expect(flipped.session.pending).toEqual(
          some({
            left: '-0',
            operator,
            restore: { showing: 'typing', entry: entry.negate(entry.blank) },
          }),
        )
        expect(flipped.sent).toEqual([])
      }),
    )
  })

  // Delete is a step back, not just a character out of a literal: emptying the literal
  // unwinds the operator, then the operand under it, and enough of them reach the
  // beginning from wherever the calculator was.
  it('unwinds a calculation being built, all the way back to the beginning', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 40 }), answers, (pressed, given) => {
        const { press, fold } = driven(given)
        const built = fold(pressed)
        fc.pre(built.session.status.status === 'idle')
        const deletes = Array.from({ length: 60 }, (): Key => ({ press: 'backspace' }))
        expect(deletes.reduce(press, built).session).toEqual(initial)
      }),
    )
  })

  // Stepping out of the operator hands back the literal it froze, still being typed —
  // so the digits under it are edited away one at a time, exactly as they were entered.
  it('steps out of a committed operator rather than stopping at it', () => {
    const { press, fold } = driven(UNANSWERED)
    const built = fold([...typed('12'), { press: 'operator', operator: 'add' }, ...typed('34')])
    const erase = (run: Run, times: number): Run =>
      Array.from({ length: times }, (): Key => ({ press: 'backspace' })).reduce(press, run)

    expect(current(erase(built, 2).session)).toBe('0')
    expect(current(erase(built, 3).session)).toBe('12')
    expect(erase(built, 3).session.pending.some).toBe(false)
    expect(erase(built, 3).session.display.showing).toBe('typing')
    expect(current(erase(built, 4).session)).toBe('1')
    expect(current(erase(built, 5).session)).toBe('0')
    expect(erase(built, 6).session).toEqual(initial)
  })

  // Nothing orders a keypress against a request already in flight, so an answer can
  // land on a session that has moved on — after an AC, or after a second request.
  // A fold always settles what it sends before the next key, so its sessions are never
  // awaiting and every one of them is a session an answer is stale for.
  it('ignores an answer the session is no longer waiting for', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 40 }), answers, outcomes, (pressed, given, late) => {
        const settled = driven(given).fold(pressed).session
        expect(settled.status.status).not.toBe('awaiting')
        expect(applyOutcome(settled, late)).toEqual(settled)
      }),
    )
  })

  // What a percent asks for is a claim about the calculation sent, not about the answer,
  // so it needs no arithmetic and belongs here rather than against the service.
  it('asks for a hundredth of whatever is showing', () => {
    fc.assert(
      fc.property(fc.array(keys, { maxLength: 30 }), answers, (pressed, given) => {
        const { press, fold } = driven(given)
        const before = fold(pressed)
        fc.pre(before.session.status.status === 'idle')

        const showing = current(before.session)
        const after = press(before, { press: 'percent' })
        expect(after.sent.slice(before.sent.length)).toEqual([
          { kind: 'binary', operator: 'divide', left: showing, right: '100' },
        ])
      }),
    )
  })

  // A percent and a sign flip both answer with a value that stands as the pending
  // operation's right operand. The next operator has to confirm with it, not replace the
  // operator and drop it — again a claim about what is sent, and provable without an
  // oracle by naming the answer that was given.
  it('confirms the pending operation with a computed operand rather than dropping it', () => {
    fc.assert(
      fc.property(operators, operators, successes, (pending, next, answered) => {
        const { press, fold } = driven([answered])
        const built = fold([
          ...typed('12'),
          { press: 'operator', operator: pending },
          ...typed('34'),
          { press: 'percent' },
        ])
        expect(built.sent).toEqual([{ kind: 'binary', operator: 'divide', left: '34', right: '100' }])

        const confirmed = press(built, { press: 'operator', operator: next })
        expect(confirmed.sent.slice(1)).toEqual([
          { kind: 'binary', operator: pending, left: '12', right: answered.result },
        ])
      }),
    )
  })

  // The sequencing claim, driven by the integer oracle: an operator confirms the pending
  // calculation and starts the next, so a run of them folds left to right and the answer
  // to each becomes the left operand of the one after. A mis-ordered operand or a dropped
  // carry lands on a different number than the independent fold does.
  it('chains left to right, carrying each answer into the next calculation', () => {
    fc.assert(
      fc.property(whole, fc.array(fc.tuple(chainable, whole), { minLength: 1, maxLength: 5 }), (head, rest) => {
        const pressed: Key[] = [...typed(`${head}`)]
        let expected = BigInt(head)
        for (const [operator, operand] of rest) {
          pressed.push({ press: 'operator', operator }, ...typed(`${operand}`))
          expected = applyInt(expected, operator, BigInt(operand))
        }
        pressed.push({ press: 'equals' })

        expect(current(foldChain(pressed))).toBe(`${expected}`)
      }),
    )
  })

  // The pill above the display shows the last calculation the user composed. A percent
  // and a sign flip are the calculator's own arithmetic, issued on the user's behalf, so
  // neither counts — which is the same predicate the history will read.
  it('remembers the last composed calculation, never an implied one', () => {
    const { press, fold } = driven([{ ok: true, result: '7' }])
    const composed = fold([...typed('12'), { press: 'operator', operator: 'add' }, ...typed('34'), { press: 'equals' }])
    expect(composed.session.last).toEqual(
      some({ kind: 'binary', operator: 'add', left: '12', right: '34' }),
    )

    const percented = press(composed, { press: 'percent' })
    expect(percented.session.last).toEqual(composed.session.last)

    const negated = press(composed, { press: 'negate' })
    expect(negated.session.last).toEqual(composed.session.last)
  })

  it('carries the last composed calculation across a chained operator', () => {
    const { fold } = driven([{ ok: true, result: '46' }])
    const chained = fold([
      ...typed('12'),
      { press: 'operator', operator: 'add' },
      ...typed('34'),
      { press: 'operator', operator: 'multiply' },
    ])
    expect(chained.session.last).toEqual(
      some({ kind: 'binary', operator: 'add', left: '12', right: '34' }),
    )
  })

  // Unwinding past an operator is not the place to remember one for equals to replay:
  // what it would replay was settled and then stepped back out of.
  it('leaves nothing for equals to replay after unwinding past an operator', () => {
    const { press, fold } = driven([{ ok: true, result: '8' }])
    const settled = fold([
      ...typed('5'),
      { press: 'operator', operator: 'add' },
      ...typed('3'),
      { press: 'equals' },
    ])
    expect(settled.sent).toEqual([{ kind: 'binary', operator: 'add', left: '5', right: '3' }])

    const unwound = press(press(settled, { press: 'operator', operator: 'add' }), { press: 'backspace' })
    expect(press(unwound, { press: 'equals' }).sent).toEqual(settled.sent)
  })
})
