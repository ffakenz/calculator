package mapping

import (
	"encoding/json"
	"io"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

const binaryKind = "binary"

var calculationFields = [...]string{"kind", "operator", "left", "right"}

// Decode is where raw input becomes a calculation. Not a struct: encoding/json
// matches struct fields case-insensitively, so "LEFT" fills "left" and the
// answer would depend on JSON key order, which carries no meaning. Once
// encoding/json/v2 is stable — it matches case-sensitively and rejects unknown
// members — this becomes a struct and the key-set check goes away. v1 keeps its
// loose matching for compatibility, so that is a migration, not an upgrade.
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
		return nil, malformed("a calculation carries no other field"), false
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
