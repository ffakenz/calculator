import { calculatorAt } from './api/calculator'
import { apiBaseUrl, displayDecimals } from './config'
import { Calculator } from './ui/Calculator'

const calculate = calculatorAt(apiBaseUrl)

export const App = () => (
  <main className="flex min-h-dvh items-center justify-center bg-neutral-950 p-4">
    <Calculator calculate={calculate} decimals={displayDecimals} />
  </main>
)
