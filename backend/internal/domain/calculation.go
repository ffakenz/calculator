package domain

// Calculation is the operation union, sealed like Operator. v1 ships the binary
// variant; unary and expression join it as further implementations.
type Calculation interface {
	evaluate() (Number, Failure, bool)
}

type binary struct {
	operator Operator
	left     Number
	right    Number
}

func NewBinary(operator Operator, left, right Number) Calculation {
	return binary{operator: operator, left: left, right: right}
}

func (b binary) evaluate() (Number, Failure, bool) { return b.operator.apply(b.left, b.right) }

// Evaluate folds a calculation into a number or a typed domain failure. Each
// variant supplies its own case, so widening operands to sub-expressions later
// makes the fold recursive without reshaping it.
func Evaluate(calculation Calculation) (Number, Failure, bool) {
	return calculation.evaluate()
}
