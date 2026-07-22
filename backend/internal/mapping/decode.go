package mapping

import (
	jsonv2 "encoding/json/v2"
	"errors"
	"io"
	"mime"
	"net/http"
	"strconv"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

const (
	binaryKind    = "binary"
	jsonMediaType = "application/json"
)

type calculationRequest struct {
	Kind     string `json:"kind"`
	Operator string `json:"operator"`
	Left     string `json:"left"`
	Right    string `json:"right"`
}

// Decode is where raw input becomes a calculation. Field names match
// case-sensitively and unknown members are rejected, so an absent field arrives
// as "" and dies in the smart constructor it is handed to.
func Decode(mediaType string, body io.Reader) (domain.Calculation, domain.Failure, bool) {
	if !isJSON(mediaType) {
		return nil, malformed("content type must be " + jsonMediaType), false
	}
	var request calculationRequest
	if err := jsonv2.UnmarshalRead(body, &request, jsonv2.RejectUnknownMembers(true)); err != nil {
		return nil, malformed(unreadable(err)), false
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

// isJSON reads the media type alone: "application/json; charset=utf-8" names the
// same type as "application/json".
func isJSON(mediaType string) bool {
	parsed, _, err := mime.ParseMediaType(mediaType)
	return err == nil && parsed == jsonMediaType
}

// unreadable distinguishes a body too large to read from one that was read and
// is not a calculation. Both are boundary failures; only the second is about
// what the body says, and reporting the first as the second is a lie.
func unreadable(err error) string {
	var tooLarge *http.MaxBytesError
	if errors.As(err, &tooLarge) {
		return "body exceeds " + strconv.FormatInt(tooLarge.Limit, 10) + " bytes"
	}
	return "body is not a calculation"
}

func malformed(message string) domain.Failure {
	return domain.Failure{Code: domain.MalformedInput, Message: message}
}
