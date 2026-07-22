package domain

// Calculation is the operation union, sealed like Operator: binary is its only
// inhabitant, so a calculation is an operator and exactly two operands.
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

// Evaluate folds a calculation into a number or a typed domain failure; each
// variant supplies its own case.
func Evaluate(calculation Calculation) (Number, Failure, bool) {
	return calculation.evaluate()
}
