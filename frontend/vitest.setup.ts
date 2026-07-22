import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterEach } from 'vitest'

// Without globals, Testing Library never registers its own teardown, and one test's
// DOM would still be mounted under the next one's.
afterEach(cleanup)
