package mapping

import (
	jsonv2 "encoding/json/v2"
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

// Decode is where raw input becomes a calculation. encoding/json/v2 matches
// field names case-sensitively and rejects unknown members, so an absent field
// arrives as "" and dies in the smart constructor it is handed to.
func Decode(body io.Reader) (domain.Calculation, domain.Failure, bool) {
	var request calculationRequest
	if err := jsonv2.UnmarshalRead(body, &request, jsonv2.RejectUnknownMembers(true)); err != nil {
		return nil, malformed("body is not a calculation"), false
	}
	if request.Kind != binaryKind {
		return nil, malformed("kind must be " + binaryKind), false
	}
	operator, isOperator := domain.ParseOperator(request.Operator)
	if !isOperator {
		return nil, malformed("operator is not one of the supported operations"), false
	}
	left, isDecimal := domain.ParseDecimal(request.Left)
	if !isDecimal {
		return nil, malformed("left is not a decimal number"), false
	}
	right, isDecimal := domain.ParseDecimal(request.Right)
	if !isDecimal {
		return nil, malformed("right is not a decimal number"), false
	}
	return domain.NewBinary(operator, left, right), domain.Failure{}, true
}

func malformed(message string) domain.Failure {
	return domain.Failure{Code: domain.MalformedInput, Message: message}
}
