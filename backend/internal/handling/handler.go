package handling

import (
	"encoding/json"
	"net/http"

	"github.com/ffakenz/calculator/backend/internal/mapping"
	"github.com/ffakenz/calculator/backend/internal/service"
)

const calculationsPath = "/api/v1/calculations"

func NewHandler(calculator service.Calculator) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc(calculationsPath, func(writer http.ResponseWriter, request *http.Request) {
		if request.Method != http.MethodPost {
			writer.Header().Set("Allow", http.MethodPost)
			writer.WriteHeader(http.StatusMethodNotAllowed)
			return
		}
		status, response := calculate(calculator, request)
		writer.Header().Set("Content-Type", "application/json")
		writer.WriteHeader(status)
		_ = json.NewEncoder(writer).Encode(response)
	})
	return mux
}

func calculate(calculator service.Calculator, request *http.Request) (int, mapping.Response) {
	calculation, err := mapping.Decode(request.Body)
	if err != nil {
		return mapping.RenderError(err)
	}
	return mapping.Render(calculator.Evaluate(calculation))
}
