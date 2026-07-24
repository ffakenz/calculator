import { describe, expect, it } from 'vitest'
import fc from 'fast-check'

import { backspace, blank, digit, negate, operand, point, text, type Entry } from './entry'
import { DIGITS, type Digit } from './key'
import { parseRational } from './rational'

type Edit = { readonly edit: 'digit'; readonly digit: Digit } | { readonly edit: 'point' | 'negate' | 'backspace' }

const edits: fc.Arbitrary<Edit> = fc.oneof(
  fc.constantFrom(...DIGITS).map((digit) => ({ edit: 'digit', digit }) as const),
  fc.constantFrom({ edit: 'point' } as const, { edit: 'negate' } as const, { edit: 'backspace' } as const),
)

const apply = (entry: Entry, key: Edit): Entry => {
  switch (key.edit) {
    case 'digit':
      return digit(entry, key.digit)
    case 'point':
      return point(entry)
    case 'negate':
      return negate(entry)
    case 'backspace':
      return backspace(entry)
  }
}

const typing = fc.array(edits, { maxLength: 40 }).map((keys) => keys.reduce(apply, blank))

describe('the literal being typed', () => {
  // parseRational is the operand predicate on this side; the integration suite is what
  // holds it to the running service, so this reaches the contract through that.
  it('is always an operand the contract admits', () => {
    fc.assert(
      fc.property(typing, (entry) => {
        expect(parseRational(operand(entry)).some).toBe(true)
      }),
    )
  })

  it('never grows a second decimal point, and is never empty', () => {
    fc.assert(
      fc.property(typing, (entry) => {
        expect(text(entry).split('.').length).toBeLessThanOrEqual(2)
        expect(text(entry)).not.toBe('')
        expect(text(entry)).not.toBe('-')
      }),
    )
  })

  it('deletes back to zero, sign and all', () => {
    fc.assert(
      fc.property(typing, (entry) => {
        const erased = Array.from(text(entry)).reduce(backspace, entry)
        expect(erased).toEqual(blank)
        expect(text(erased)).toBe('0')
      }),
    )
  })

  // The one exception is the reset rule above: deleting the last character clears
  // the sign too, so a digit typed onto a bare "-0" cannot be undone back to it.
  it('undoes a digit with a backspace, whenever the digit landed', () => {
    fc.assert(
      fc.property(
        typing,
        fc.constantFrom(...DIGITS),
        (entry, pressed) => {
          const typed = digit(entry, pressed)
          fc.pre(text(typed) !== text(entry) && text(entry) !== '-0')
          expect(backspace(typed)).toEqual(entry)
        },
      ),
    )
  })

  it('stops growing once it fills the display', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...DIGITS.filter((digit) => digit !== '0')), {
          minLength: 20,
          maxLength: 40,
        }),
        (pressed) => {
          const full = pressed.reduce(digit, blank)
          expect(digit(full, '7')).toEqual(full)
        },
      ),
    )
  })

  it('toggles the sign back and forth', () => {
    fc.assert(
      fc.property(typing, (entry) => {
        expect(negate(negate(entry))).toEqual(entry)
      }),
    )
  })
})
