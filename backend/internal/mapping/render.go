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
