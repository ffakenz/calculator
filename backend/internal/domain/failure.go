package domain

type ErrorCode string

const (
	MalformedInput ErrorCode = "MALFORMED_INPUT"
	DivisionByZero ErrorCode = "DIVISION_BY_ZERO"
)

// Failure is an expected failure carried as a value. The code is the contract;
// the message is for people.
type Failure struct {
	Code    ErrorCode
	Message string
}

func (f Failure) Error() string { return f.Message }

var errDivisionByZero = Failure{Code: DivisionByZero, Message: "division by zero"}
