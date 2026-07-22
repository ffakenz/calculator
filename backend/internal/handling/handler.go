package handling

import (
	"io"
	"net/http"

	"github.com/ffakenz/calculator/backend/internal/mapping"
	"github.com/ffakenz/calculator/backend/internal/service"
)

const (
	calculationsPath = "/api/v1/calculations"

	// A calculation is four short strings; a larger body is not one. The bound is
	// on bytes read, so a body that never ends cannot grow the memory one
	// request costs. What a request can cost in arithmetic is bounded elsewhere,
	// by the operand grammar.
	maxRequestBytes = 64 << 10

	servedMethods    = "OPTIONS, POST"
	preflightHeaders = "Content-Type"
)

func NewHandler(calculator service.Calculator, allowedOrigin string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc(calculationsPath, func(writer http.ResponseWriter, request *http.Request) {
		switch request.Method {
		case http.MethodOptions:
			writer.Header().Set("Access-Control-Allow-Methods", servedMethods)
			writer.Header().Set("Access-Control-Allow-Headers", preflightHeaders)
			writer.WriteHeader(http.StatusNoContent)
		case http.MethodPost:
			status, response := calculate(
				calculator,
				request.Header.Get("Content-Type"),
				http.MaxBytesReader(writer, request.Body, maxRequestBytes),
			)
			writer.Header().Set("Content-Type", "application/json")
			writer.WriteHeader(status)
			_ = mapping.Encode(writer, response)
		default:
			writer.Header().Set("Allow", servedMethods)
			writer.WriteHeader(http.StatusMethodNotAllowed)
		}
	})
	// A path this service does not serve gets the treatment an unserved method
	// gets: a status and no body. No calculation was attempted, so there is no
	// union to report, and the client is never handed prose it cannot parse.
	mux.HandleFunc("/", func(writer http.ResponseWriter, _ *http.Request) {
		writer.WriteHeader(http.StatusNotFound)
	})
	return withOrigin(allowedOrigin, mux)
}

// withOrigin grants the configured origin read access to every response. Vary is
// set even when no grant is made: the headers turn on the request's Origin, so a
// shared cache keyed without it would replay one origin's grant to another.
func withOrigin(allowed string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(writer http.ResponseWriter, request *http.Request) {
		writer.Header().Set("Vary", "Origin")
		if origin := request.Header.Get("Origin"); origin != "" && origin == allowed {
			writer.Header().Set("Access-Control-Allow-Origin", origin)
		}
		next.ServeHTTP(writer, request)
	})
}

func calculate(calculator service.Calculator, mediaType string, body io.Reader) (int, mapping.Response) {
	calculation, failure, isCalculation := mapping.Decode(mediaType, body)
	if !isCalculation {
		return mapping.RenderFailure(failure)
	}
	result, failure, isResult := calculator.Evaluate(calculation)
	if !isResult {
		return mapping.RenderFailure(failure)
	}
	return mapping.RenderResult(result)
}
