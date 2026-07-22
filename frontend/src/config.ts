const DEFAULT_BASE_URL = 'http://localhost:8080/api/v1'

/** ADR 6's default: enough places that a terminating result is almost always whole. */
const DEFAULT_DECIMALS = 12

/**
 * Long division costs one step per place, and no display has room for more than this
 * many, so a mistyped variable cannot turn a keypress into a hang.
 */
const MAX_DECIMALS = 64

export const apiBaseUrl: string = readUrl(import.meta.env.VITE_API_BASE_URL)

export const displayDecimals: number = readDecimals(import.meta.env.VITE_DISPLAY_DECIMALS)

// An unset variable and one set to nothing mean the same thing to a reader, so they
// mean the same thing here.
function readUrl(configured: string | undefined): string {
  return configured === undefined || configured === '' ? DEFAULT_BASE_URL : configured
}

function readDecimals(configured: string | undefined): number {
  const places = Number.parseInt(configured ?? '', 10)
  return Number.isInteger(places) && places >= 0 && places <= MAX_DECIMALS ? places : DEFAULT_DECIMALS
}
