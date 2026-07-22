package domain

// Evaluate folds a calculation into a number or a typed domain failure. Each
// variant supplies its own case, so widening operands to sub-expressions later
// makes the fold recursive without reshaping it.
func Evaluate(calculation Calculation) (Number, Failure, bool) {
	return calculation.evaluate()
}
