package mapping

import (
	"encoding/json"
	"io"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

const binaryKind = "binary"

var calculationFields = [...]string{"kind", "operator", "left", "right"}

// Decode is where raw input becomes a calculation. It reads the body as an exact
// set of named strings rather than into a struct: encoding/json matches struct
// fields case-insensitively, so "LEFT" would fill "left" and slip past
// DisallowUnknownFields — accepted as a field it must reject, and answering with
// an operand the request never named.
func Decode(body io.Reader) (domain.Calculation, domain.Failure, bool) {
	decoder := json.NewDecoder(body)

	var fields map[string]string
	if err := decoder.Decode(&fields); err != nil {
		return nil, malformed("body is not a calculation"), false
	}
	if decoder.More() {
		return nil, malformed("body carries more than one calculation"), false
	}
	for _, name := range calculationFields {
		if _, named := fields[name]; !named {
			return nil, malformed(name + " is missing"), false
		}
	}
	if len(fields) != len(calculationFields) {
		return nil, malformed("a calculation carries no field beyond kind, operator, left and right"), false
	}
	if fields["kind"] != binaryKind {
		return nil, malformed("kind must be " + binaryKind), false
	}
	operator, isOperator := domain.ParseOperator(fields["operator"])
	if !isOperator {
		return nil, malformed("operator is not one of the supported operations"), false
	}
	left, isDecimal := domain.ParseDecimal(fields["left"])
	if !isDecimal {
		return nil, malformed("left is not a decimal number"), false
	}
	right, isDecimal := domain.ParseDecimal(fields["right"])
	if !isDecimal {
		return nil, malformed("right is not a decimal number"), false
	}
	return domain.NewBinary(operator, left, right), domain.Failure{}, true
}

func malformed(message string) domain.Failure {
	return domain.Failure{Code: domain.MalformedInput, Message: message}
}
