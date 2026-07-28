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

type exponentiation struct{}

func (exponentiation) apply(left, right Number) (Number, Failure, bool) {
	return left.pow(right)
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
	case "power":
		return exponentiation{}, true
	}
	return nil, false
}
