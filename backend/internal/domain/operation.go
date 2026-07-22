package domain

// Operator is sealed: the unexported method admits only the four implementations
// below, so evaluation dispatches exhaustively and needs no default case.
type Operator interface {
	apply(left, right Number) (Number, Failure, bool)
}

type addition struct{}

func (addition) apply(left, right Number) (Number, Failure, bool) {
	return left.add(right), Failure{}, true
}

type subtraction struct{}

func (subtraction) apply(left, right Number) (Number, Failure, bool) {
	return left.sub(right), Failure{}, true
}

type multiplication struct{}

func (multiplication) apply(left, right Number) (Number, Failure, bool) {
	return left.mul(right), Failure{}, true
}

type division struct{}

func (division) apply(left, right Number) (Number, Failure, bool) {
	quotient, isDivisible := left.div(right)
	if !isDivisible {
		return Number{}, divisionByZero(), false
	}
	return quotient, Failure{}, true
}

func ParseOperator(name string) (Operator, bool) {
	switch name {
	case "add":
		return addition{}, true
	case "subtract":
		return subtraction{}, true
	case "multiply":
		return multiplication{}, true
	case "divide":
		return division{}, true
	}
	return nil, false
}

// Calculation is the operation union, likewise sealed. v1 ships the binary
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
