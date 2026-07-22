package handling_test

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/ffakenz/calculator/backend/internal/domain"
	"github.com/ffakenz/calculator/backend/internal/handling"
)

// fixedCalculator answers every calculation the same way, whatever it was asked.
// Substituting it for the real service is what the inbound port is for (ADR 8):
// it separates what the boundary decides from what the core computes.
type fixedCalculator struct {
	result   domain.Number
	failure  domain.Failure
	isResult bool
	asked    []domain.Calculation
}

func (c *fixedCalculator) Evaluate(calculation domain.Calculation) (domain.Number, domain.Failure, bool) {
	c.asked = append(c.asked, calculation)
	return c.result, c.failure, c.isResult
}

// The boundary renders the port's answer and does not form one of its own: given
// a failure the real evaluator could never produce for `add`, it still reports
// exactly that. Any arithmetic here would show up as a disagreement.
func TestTheBoundaryRendersWhateverThePortAnswers(t *testing.T) {
	for _, answer := range []struct {
		name     string
		port     *fixedCalculator
		status   int
		expected string
	}{
		{
			name:     "a failure the real evaluator would not give for add",
			port:     &fixedCalculator{failure: domain.Failure{Code: domain.DivisionByZero, Message: "division by zero"}},
			status:   http.StatusOK,
			expected: `{"ok":false,"error":{"code":"DIVISION_BY_ZERO","message":"division by zero"}}`,
		},
		{
			name:     "a result unrelated to the operands",
			port:     &fixedCalculator{result: mustParse(t, "-7.5"), isResult: true},
			status:   http.StatusOK,
			expected: `{"ok":true,"result":"-15/2"}`,
		},
	} {
		handler := handling.NewHandler(answer.port, allowedOrigin)
		recorder := postTo(t, handler, encode(t, binaryRequest("add", "1", "2")))

		if recorder.Code != answer.status {
			t.Errorf("%s: status %d, want %d", answer.name, recorder.Code, answer.status)
		}
		if got := trimmed(recorder); got != answer.expected {
			t.Errorf("%s: body %s, want %s", answer.name, got, answer.expected)
		}
	}
}

// What reaches the port is the calculation the request described — decoded once,
// unchanged. Rendering the right answer to the wrong question would otherwise
// look identical from outside.
func TestTheBoundaryHandsThePortTheDecodedCalculation(t *testing.T) {
	port := &fixedCalculator{result: mustParse(t, "0"), isResult: true}
	handler := handling.NewHandler(port, allowedOrigin)

	postTo(t, handler, encode(t, binaryRequest("divide", "22", "7")))

	if len(port.asked) != 1 {
		t.Fatalf("the port was asked %d times, want exactly 1", len(port.asked))
	}
	result, _, isResult := domain.Evaluate(port.asked[0])
	if !isResult || result.String() != "22/7" {
		t.Errorf("the port was asked for %v, want 22 ÷ 7", result)
	}
}

// A request the boundary refuses never reaches the core: rejecting it is the
// boundary's job, and the core must not be asked to interpret what failed it.
func TestARefusedRequestNeverReachesThePort(t *testing.T) {
	for _, refused := range []string{
		encode(t, binaryRequest("add", "x", "1")),
		encode(t, binaryRequest("modulo", "1", "2")),
		encode(t, map[string]any{"kind": "binary", "operator": "add", "left": "1"}),
		`{`,
	} {
		port := &fixedCalculator{result: mustParse(t, "0"), isResult: true}
		handler := handling.NewHandler(port, allowedOrigin)

		recorder := postTo(t, handler, refused)

		if recorder.Code != http.StatusBadRequest {
			t.Errorf("%s: status %d, want 400", refused, recorder.Code)
		}
		if len(port.asked) != 0 {
			t.Errorf("%s: the port was asked %d times, want none", refused, len(port.asked))
		}
	}
}

func postTo(t *testing.T, target http.Handler, body string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, serverPrefix+specEndpoint, strings.NewReader(body))
	request.Header.Set("Content-Type", mediaTypeOf(t))
	recorder := httptest.NewRecorder()
	target.ServeHTTP(recorder, request)
	return recorder
}

func trimmed(recorder *httptest.ResponseRecorder) string {
	return strings.TrimSpace(recorder.Body.String())
}

func mustParse(t *testing.T, operand string) domain.Number {
	t.Helper()
	number, ok := domain.ParseOperand(operand)
	if !ok {
		t.Fatalf("not an operand: %q", operand)
	}
	return number
}
