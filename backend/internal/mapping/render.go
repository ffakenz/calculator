package mapping

import (
	"errors"
	"net/http"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

// Response is the result-or-error union. Its members are unexported, so no
// other package can shape a response body; each one knows the status it rides
// at, which is the only thing that varies between them.
type Response interface {
	status() int
}

type successResponse struct {
	OK     bool   `json:"ok"`
	Result string `json:"result"`
}

func (successResponse) status() int { return http.StatusOK }

type errorResponse struct {
	OK    bool      `json:"ok"`
	Error errorBody `json:"error"`
}

// status keys the status to the layer that failed: the boundary rejects a
// request that never satisfied the contract, while a domain failure is a result
// like any other and rides at 200.
func (r errorResponse) status() int {
	if r.Error.Code == domain.MalformedInput {
		return http.StatusBadRequest
	}
	return http.StatusOK
}

type errorBody struct {
	Code    domain.ErrorCode `json:"code"`
	Message string           `json:"message"`
}

func Render(result domain.Number, err error) (int, Response) {
	if err != nil {
		return RenderError(err)
	}
	response := successResponse{OK: true, Result: result.String()}
	return response.status(), response
}

func RenderError(err error) (int, Response) {
	failure := asFailure(err)
	response := errorResponse{OK: false, Error: errorBody{Code: failure.Code, Message: failure.Message}}
	return response.status(), response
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
