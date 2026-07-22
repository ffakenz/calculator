const DEFAULT_BASE_URL = 'http://localhost:8080/api/v1'

/** ADR 6's default: enough places that a terminating result is almost always whole. */
const DEFAULT_DECIMALS = 12

export const apiBaseUrl: string = import.meta.env.VITE_API_BASE_URL ?? DEFAULT_BASE_URL

export const displayDecimals: number = readDecimals(import.meta.env.VITE_DISPLAY_DECIMALS)

function readDecimals(configured: string | undefined): number {
  const places = Number.parseInt(configured ?? '', 10)
  return Number.isInteger(places) && places >= 0 ? places : DEFAULT_DECIMALS
}
