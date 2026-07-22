package handling

import (
	"io"
	"net/http"

	"github.com/ffakenz/calculator/backend/internal/mapping"
	"github.com/ffakenz/calculator/backend/internal/service"
)

const (
	calculationsPath = "/api/v1/calculations"

	// A calculation is four short strings. Anything larger is not one, and
	// unbounded operands would buy arbitrary arithmetic with one request.
	maxRequestBytes = 64 << 10
)

func NewHandler(calculator service.Calculator) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc(calculationsPath, func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodPost {
			writer.Header().Set("Allow", http.MethodPost)
			writer.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		status, response := calculate(calculator, http.MaxBytesReader(writer, request.Body, maxRequestBytes))
		writer.Header().Set("Content-Type", "application/json")
		writer.WriteHeader(status)
		_ = mapping.Encode(writer, response)
	})
	return mux
}

func calculate(calculator service.Calculator, body io.Reader) (int, mapping.Response) {
	calculation, failure, isCalculation := mapping.Decode(body)
	if !isCalculation {
		return mapping.RenderFailure(failure)
	}
	result, failure, isResult := calculator.Evaluate(calculation)
	if !isResult {
		return mapping.RenderFailure(failure)
	}
	return mapping.RenderResult(result)
}
