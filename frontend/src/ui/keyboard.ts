import { none, some, type Option } from '../domain/option'
import { isDigit, type Key } from '../domain/key'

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

  if (isDigit(event.key)) return some({ press: 'digit', digit: event.key })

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
    case '^':
      return some({ press: 'operator', operator: 'power' })
    // The one shorthand with a spelling of its own. x², x³ and 1/x have none, and need
    // none: they are ^2, ^3 and ^-1, all of which the keyboard already reaches.
    case 'r':
    case 'R':
      return some({ press: 'raise', exponent: '1/2' })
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
