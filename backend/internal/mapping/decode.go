package mapping

import (
	"encoding/json"
	"io"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

const binaryKind = "binary"

type calculationRequest struct {
	Kind     string `json:"kind"`
	Operator string `json:"operator"`
	Left     string `json:"left"`
	Right    string `json:"right"`
}

// Decode is where raw input becomes a calculation. A missing field decodes to
// the empty string, which no smart constructor accepts, so absent and malformed
// operands leave by the same door.
func Decode(body io.Reader) (domain.Calculation, error) {
	decoder := json.NewDecoder(body)
	decoder.DisallowUnknownFields()

	var request calculationRequest
	if err := decoder.Decode(&request); err != nil {
		return nil, err
	}
	if decoder.More() {
		return nil, malformed("body carries more than one calculation")
	}
	if request.Kind != binaryKind {
		return nil, malformed("kind must be " + binaryKind)
	}
	operator, isOperator := domain.ParseOperator(request.Operator)
	if !isOperator {
		return nil, malformed("operator is not one of the supported operations")
	}
	left, isDecimal := domain.ParseDecimal(request.Left)
	if !isDecimal {
		return nil, malformed("left is not a decimal number")
	}
	right, isDecimal := domain.ParseDecimal(request.Right)
	if !isDecimal {
		return nil, malformed("right is not a decimal number")
	}
	return domain.NewBinary(operator, left, right), nil
}

func malformed(message string) error {
	return domain.Failure{Code: domain.MalformedInput, Message: message}
}
