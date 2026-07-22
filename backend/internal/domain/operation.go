package domain

// Operator is sealed: the unexported method admits only the four implementations
// below, so evaluation dispatches exhaustively and needs no default case.
type Operator interface {
	apply(left, right Number) (Number, error)
}

type addition struct{}

func (addition) apply(left, right Number) (Number, error) { return left.add(right), nil }

type subtraction struct{}

func (subtraction) apply(left, right Number) (Number, error) { return left.sub(right), nil }

type multiplication struct{}

func (multiplication) apply(left, right Number) (Number, error) { return left.mul(right), nil }

type division struct{}

func (division) apply(left, right Number) (Number, error) {
	quotient, ok := left.div(right)
	if !ok {
		return Number{}, errDivisionByZero
	}
	return quotient, nil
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
	evaluate() (Number, error)
}

type binary struct {
	operator Operator
	left     Number
	right    Number
}

func NewBinary(operator Operator, left, right Number) Calculation {
	return binary{operator: operator, left: left, right: right}
}

func (b binary) evaluate() (Number, error) { return b.operator.apply(b.left, b.right) }
