package domain

type ErrorCode string

const (
	MalformedInput        ErrorCode = "MALFORMED_INPUT"
	DivisionByZero        ErrorCode = "DIVISION_BY_ZERO"
	UnrepresentableResult ErrorCode = "UNREPRESENTABLE_RESULT"
)

// Failure is an expected failure carried as a value. It travels beside a
// comma-ok discriminant, so a caller cannot receive one without being told to
// look at it. The code is the contract; the message is for people.
type Failure struct {
	Code    ErrorCode
	Message string
}

func divisionByZero() Failure {
	return Failure{Code: DivisionByZero, Message: "division by zero"}
}

// The exponent asked for a value the rational domain cannot hold — either one with
// no exact rational form, or one too large to represent (ADR 14). The two share a
// code because no caller can act differently on them, and part on the message.
func unrepresentableResult(reason string) Failure {
	return Failure{Code: UnrepresentableResult, Message: reason}
}
