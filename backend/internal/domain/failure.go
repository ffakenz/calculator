package domain

type ErrorCode string

const (
	MalformedInput ErrorCode = "MALFORMED_INPUT"
	DivisionByZero ErrorCode = "DIVISION_BY_ZERO"
)

// Failure is an expected failure carried as a value, never thrown and never a
// Go error: it travels beside a comma-ok discriminant, so a caller cannot
// receive one without being told to look at it. The code is the contract; the
// message is for people.
type Failure struct {
	Code    ErrorCode
	Message string
}

func divisionByZero() Failure {
	return Failure{Code: DivisionByZero, Message: "division by zero"}
}
