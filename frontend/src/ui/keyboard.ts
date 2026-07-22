import { none, some, type Option } from '../domain/option'
import type { Digit, Key } from '../domain/key'

const DIGITS = '0123456789'

/**
 * A keystroke read as a keypress, or nothing. The aliases are the ones a keyboard
 * offers for keys the pad draws differently — `*` for ×, `/` for ÷, Enter for =, `c`
 * for AC — so the two ways in reach the same closed alphabet.
 *
 * A modifier means the keystroke belongs to the browser, not the calculator: `c` clears
 * but ⌘C copies.
 */
export const fromKeystroke = (event: KeyboardEvent): Option<Key> => {
  if (event.metaKey || event.ctrlKey || event.altKey) return none

  if (event.key.length === 1 && DIGITS.includes(event.key)) {
    return some({ press: 'digit', digit: event.key as Digit })
  }

  switch (event.key) {
    case '.':
    case ',':
      return some({ press: 'point' })
    case '+':
      return some({ press: 'operator', operator: 'add' })
    case '-':
      return some({ press: 'operator', operator: 'subtract' })
    case '*':
    case 'x':
    case 'X':
      return some({ press: 'operator', operator: 'multiply' })
    case '/':
      return some({ press: 'operator', operator: 'divide' })
    case '=':
    case 'Enter':
      return some({ press: 'equals' })
    case '%':
      return some({ press: 'percent' })
    case 'n':
    case 'N':
      return some({ press: 'negate' })
    case 'Backspace':
    case 'Delete':
      return some({ press: 'backspace' })
    case 'c':
    case 'C':
    case 'Escape':
      return some({ press: 'clear' })
    default:
      return none
  }
}
