package mapping

import (
	"errors"
	"net/http"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

// Response is the result-or-error union. Its members are unexported, so no
// other package can shape a response body; only this one can.
type Response interface {
	isResponse()
}

type successResponse struct {
	OK     bool   `json:"ok"`
	Result string `json:"result"`
}

func (successResponse) isResponse() {}

type errorResponse struct {
	OK    bool      `json:"ok"`
	Error errorBody `json:"error"`
}

func (errorResponse) isResponse() {}

type errorBody struct {
	Code    domain.ErrorCode `json:"code"`
	Message string           `json:"message"`
}

func Render(result domain.Number, err error) (int, Response) {
	if err != nil {
		return RenderError(err)
	}
	return http.StatusOK, successResponse{OK: true, Result: result.String()}
}

func RenderError(err error) (int, Response) {
	failure := asFailure(err)
	return statusFor(failure.Code), errorResponse{
		OK:    false,
		Error: errorBody{Code: failure.Code, Message: failure.Message},
	}
}

// asFailure classifies what reaches this boundary: our own typed failures pass
// through, and anything else came from reading raw input, which is malformed by
// definition — its own message is not for people to read.
func asFailure(err error) domain.Failure {
	var failure domain.Failure
	if errors.As(err, &failure) {
		return failure
	}
	return domain.Failure{Code: domain.MalformedInput, Message: "body is not a calculation"}
}

// statusFor keys the status to the layer that failed: the boundary rejects a
// request that never satisfied the contract, while a domain failure is a result
// like any other and rides at 200.
func statusFor(code domain.ErrorCode) int {
	if code == domain.MalformedInput {
		return http.StatusBadRequest
	}
	return http.StatusOK
}
