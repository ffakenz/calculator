package mapping

import (
	"encoding/json"
	"io"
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
// like any other and rides at 200. A code with no case here is one this layer
// was never taught to report — this service's fault, not the caller's, and the
// status says so rather than passing it off as a result.
func (r errorResponse) status() int {
	switch r.Error.Code {
	case domain.MalformedInput:
		return http.StatusBadRequest
	case domain.DivisionByZero, domain.UnrepresentableResult:
		return http.StatusOK
	}
	return http.StatusInternalServerError
}

type errorBody struct {
	Code    domain.ErrorCode `json:"code"`
	Message string           `json:"message"`
}

func RenderResult(result domain.Number) (int, Response) {
	response := successResponse{OK: true, Result: result.String()}
	return response.status(), response
}

func RenderFailure(failure domain.Failure) (int, Response) {
	response := errorResponse{OK: false, Error: errorBody{Code: failure.Code, Message: failure.Message}}
	return response.status(), response
}

// Encode writes the response body. The wire format belongs to this layer, so the
// adapter above writes bytes and a status and nothing else.
func Encode(writer io.Writer, response Response) error {
	return json.NewEncoder(writer).Encode(response)
}
