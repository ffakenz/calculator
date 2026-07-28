package handling_test

import (
	"context"
	"encoding/json"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"
	"testing/quick"

	"github.com/getkin/kin-openapi/openapi3"
	"github.com/getkin/kin-openapi/openapi3filter"
	"github.com/getkin/kin-openapi/routers"

	"github.com/ffakenz/calculator/backend/internal/handling"
	"github.com/ffakenz/calculator/backend/internal/service"
)

const (
	specPath     = "../../../docs/api-spec.yml"
	specEndpoint = "/calculations"
	serverPrefix = "/api/v1"

	allowedOrigin  = "http://localhost:5173"
	strangerOrigin = "http://stranger.example"
)

var (
	handler = handling.NewHandler(service.New(), allowedOrigin)

	// contract is docs/api-spec.yml, the oracle every assertion below reads.
	// Loaded once: a spec that does not parse or does not satisfy OpenAPI is a
	// failure of the contract itself, before any handler is exercised.
	contract = mustLoadContract()

	// route pairs the endpoint with the operation openapi3filter validates against.
	route = mustFindRoute(contract)
)

func mustLoadContract() *openapi3.T {
	document, err := openapi3.NewLoader().LoadFromFile(specPath)
	if err != nil {
		panic("cannot load " + specPath + ": " + err.Error())
	}
	if err := document.Validate(context.Background()); err != nil {
		panic(specPath + " is not a valid OpenAPI document: " + err.Error())
	}
	return document
}

func mustFindRoute(document *openapi3.T) *routers.Route {
	item := document.Paths.Find(specEndpoint)
	if item == nil || item.Post == nil {
		panic(specPath + " declares no POST " + specEndpoint)
	}
	return &routers.Route{
		Spec:      document,
		Path:      specEndpoint,
		PathItem:  item,
		Method:    http.MethodPost,
		Operation: item.Post,
	}
}

// validatesAsRequest hands a body to the same machinery that validates
// responses, so the request schema is enforced by the document rather than
// restated in Go.
func validatesAsRequest(t *testing.T, body string) error {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, serverPrefix+specEndpoint, strings.NewReader(body))
	request.Header.Set("Content-Type", mediaTypeOf(t))
	return openapi3filter.ValidateRequest(context.Background(), &openapi3filter.RequestValidationInput{
		Request: request,
		Route:   route,
	})
}

// conforms validates an exchange against every constraint the document expresses.
func conforms(t *testing.T, request *http.Request, recorder *httptest.ResponseRecorder) error {
	t.Helper()
	input := &openapi3filter.ResponseValidationInput{
		RequestValidationInput: &openapi3filter.RequestValidationInput{Request: request, Route: route},
		Status:                 recorder.Code,
		Header:                 recorder.Header(),
		Options:                &openapi3filter.Options{IncludeResponseStatus: true},
	}
	input.SetBodyBytes(recorder.Body.Bytes())
	return openapi3filter.ValidateResponse(context.Background(), input)
}

func TestEveryResponseConformsToTheSchema(t *testing.T) {
	exchanges := []struct {
		name string
		body any
	}{
		{"success", binaryRequest("add", "0.1", "0.2")},
		{"non-terminating", binaryRequest("divide", "22", "7")},
		{"division by zero", binaryRequest("divide", "1", "0")},
		{"exact root", binaryRequest("power", "9", "1/2")},
		{"irrational root", binaryRequest("power", "2", "1/2")},
		{"oversized power", binaryRequest("power", "2", "99999999999")},
		{"malformed operand", binaryRequest("add", "x", "1")},
		{"unknown operator", binaryRequest("modulo", "1", "2")},
		{"unknown kind", map[string]any{"kind": "unary", "operator": "add", "left": "1", "right": "2"}},
		{"missing field", map[string]any{"kind": "binary", "operator": "add", "left": "1"}},
		{"case-variant field", map[string]any{"KIND": "binary", "OPERATOR": "add", "LEFT": "1", "RIGHT": "2"}},
	}
	for _, exchange := range exchanges {
		request, recorder := exchangeOf(t, encode(t, exchange.body))
		if err := conforms(t, request, recorder); err != nil {
			t.Errorf("%s: %v\nbody: %s", exchange.name, err, recorder.Body)
		}
	}
}

// The spec's own examples, replayed through the real handler. Schema conformance
// proves the shape; only these prove the arithmetic the document advertises.
func TestSpecExamplesReplayThroughTheHandler(t *testing.T) {
	requests := operationExamples(t, route.Operation.RequestBody.Value.Content)
	replay := []struct {
		request  string
		status   int
		response string
	}{
		{request: "divide", status: http.StatusOK, response: "success-nonterminating"},
		{request: "add-decimals", status: http.StatusOK, response: "success"},
		{request: "chain-a-result", status: http.StatusOK, response: "success-chained"},
		{request: "square-root", status: http.StatusOK, response: "success-root"},
	}
	for _, example := range replay {
		body, found := requests[example.request]
		if !found {
			t.Fatalf("the spec has no request example %q", example.request)
		}
		expected := responseExample(t, example.status, example.response)

		_, recorder := exchangeOf(t, encode(t, body))

		if recorder.Code != example.status {
			t.Errorf("%s: status %d, want %d", example.response, recorder.Code, example.status)
		}
		if got := recorder.Body.String(); strings.TrimSpace(got) != encode(t, expected) {
			t.Errorf("%s: body %s, want %s", example.response, got, encode(t, expected))
		}
	}
}

// Every documented failure example must be reachable from the boundary, so a
// documented error cannot describe something the service never returns.
func TestDocumentedFailuresAreReachable(t *testing.T) {
	reachable := map[string]map[string]any{
		"division-by-zero":       binaryRequest("divide", "1", "0"),
		"malformed":              binaryRequest("add", "x", "1"),
		"unrepresentable-result": binaryRequest("power", "2", "1/2"),
	}
	for _, status := range []int{http.StatusOK, http.StatusBadRequest} {
		for name, example := range examplesFor(t, status) {
			request, found := reachable[name]
			if !found {
				continue
			}
			_, recorder := exchangeOf(t, encode(t, request))
			if recorder.Code != status {
				t.Errorf("%s: status %d, want %d", name, recorder.Code, status)
			}
			if got, want := errorCode(t, recorder), documentedCode(t, example); got != want {
				t.Errorf("%s: code %q, want %q", name, got, want)
			}
		}
	}
}

func TestSpecOperatorsAreAcceptedAndOthersAreNot(t *testing.T) {
	known := enumOf(t, "Operator")
	for _, operator := range known {
		_, recorder := exchangeOf(t, encode(t, binaryRequest(operator, "6", "3")))
		if recorder.Code != http.StatusOK || !decode(t, recorder)["ok"].(bool) {
			t.Errorf("operator %q: status %d, body %s", operator, recorder.Code, recorder.Body)
		}
	}
	check(t, func(name unknownName) bool {
		if contains(known, string(name)) {
			return true
		}
		_, recorder := exchangeOf(t, encode(t, binaryRequest(string(name), "6", "3")))
		return recorder.Code == http.StatusBadRequest && errorCode(t, recorder) == "MALFORMED_INPUT"
	})
}

func TestSpecKindIsTheOnlyAcceptedDiscriminant(t *testing.T) {
	known := propertyEnum(t, "BinaryOperation", "kind")
	for _, kind := range known {
		request := binaryRequest("add", "6", "3")
		request["kind"] = kind
		if _, recorder := exchangeOf(t, encode(t, request)); recorder.Code != http.StatusOK {
			t.Errorf("kind %q: status %d, want 200", kind, recorder.Code)
		}
	}
	check(t, func(name unknownName) bool {
		if contains(known, string(name)) {
			return true
		}
		request := binaryRequest("add", "6", "3")
		request["kind"] = string(name)
		_, recorder := exchangeOf(t, encode(t, request))
		return recorder.Code == http.StatusBadRequest && errorCode(t, recorder) == "MALFORMED_INPUT"
	})
}

// Response validation proves what the service writes. This proves what it
// accepts, with the whole request schema as the oracle — `oneOf`, the
// discriminator, the required set, `additionalProperties` and the operand
// pattern together, rather than the subset a hand-written property remembers to
// name. A request the document admits is answered; one it does not is refused.
func TestTheBoundaryAcceptsExactlyTheDocumentedRequests(t *testing.T) {
	check(t, func(candidate requestBody) bool {
		body := encode(t, map[string]any(candidate))
		documented := validatesAsRequest(t, body) == nil
		_, recorder := exchangeOf(t, body)
		if documented {
			return recorder.Code == http.StatusOK
		}
		return recorder.Code == http.StatusBadRequest && errorCode(t, recorder) == "MALFORMED_INPUT"
	})
}

// Two members of the same name make the answer depend on which one wins, and
// JSON gives that no meaning. The decoder refuses rather than choosing — the
// other half of the case-sensitivity argument, which only holds if a request
// cannot name a field twice.
func TestDuplicateMembersAreRefused(t *testing.T) {
	for _, body := range []string{
		`{"kind":"binary","operator":"add","left":"1","left":"2","right":"3"}`,
		`{"kind":"binary","operator":"add","operator":"multiply","left":"2","right":"3"}`,
		`{"kind":"binary","kind":"binary","operator":"add","left":"1","right":"2"}`,
	} {
		_, recorder := exchangeOf(t, body)
		if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "MALFORMED_INPUT" {
			t.Errorf("%s: status %d, body %s", body, recorder.Code, recorder.Body)
		}
	}
}

// Schema validation proves a response conforms; it cannot prove the boundary
// accepts exactly what the spec admits. That is this property's job.
func TestOperandsAreAcceptedExactlyOnTheSpecPattern(t *testing.T) {
	grammar := regexp.MustCompile(patternOf(t, "OperandString"))
	check(t, func(left, right maybeOperand) bool {
		_, recorder := exchangeOf(t, encode(t, binaryRequest("add", string(left), string(right))))
		if grammar.MatchString(string(left)) && grammar.MatchString(string(right)) {
			return recorder.Code == http.StatusOK
		}
		return recorder.Code == http.StatusBadRequest && errorCode(t, recorder) == "MALFORMED_INPUT"
	})
}

// A calculator chains: the client takes a result and sends it straight back as the
// next operand. ADR 10 is the claim that it always can, held here against both of
// the document's grammars and against the boundary itself.
func TestEveryResultIsAValidOperand(t *testing.T) {
	results := regexp.MustCompile(patternOf(t, "RationalString"))
	operands := regexp.MustCompile(patternOf(t, "OperandString"))

	check(t, func(left, right validOperand) bool {
		_, divided := exchangeOf(t, encode(t, binaryRequest("divide", string(left), string(right))))
		result, isResult := resultOf(t, divided)
		if !isResult {
			return divided.Code == http.StatusOK && errorCode(t, divided) == "DIVISION_BY_ZERO"
		}
		if !results.MatchString(result) || !operands.MatchString(result) {
			return false
		}
		request, chained := exchangeOf(t, encode(t, binaryRequest("multiply", result, string(right))))
		return chained.Code == http.StatusOK && conforms(t, request, chained) == nil
	})
}

func TestDecodingIsStrict(t *testing.T) {
	for _, field := range requiredOf(t, "BinaryOperation") {
		request := binaryRequest("add", "6", "3")
		delete(request, field)
		_, recorder := exchangeOf(t, encode(t, request))
		if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "MALFORMED_INPUT" {
			t.Errorf("without %q: status %d, body %s", field, recorder.Code, recorder.Body)
		}
	}
	check(t, func(field unknownName) bool {
		request := binaryRequest("add", "6", "3")
		if _, known := request[string(field)]; known {
			return true
		}
		request[string(field)] = "1"
		_, recorder := exchangeOf(t, encode(t, request))
		return recorder.Code == http.StatusBadRequest && errorCode(t, recorder) == "MALFORMED_INPUT"
	})

	one := encode(t, binaryRequest("add", "6", "3"))
	for _, body := range []string{one + one, one + " garbage"} {
		_, recorder := exchangeOf(t, body)
		if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "MALFORMED_INPUT" {
			t.Errorf("trailing content: status %d, body %s", recorder.Code, recorder.Body)
		}
	}
}

// The spec names its fields exactly, so a case variant is a different name and
// matches no field the contract defines.
func TestFieldNamesAreMatchedExactly(t *testing.T) {
	for _, field := range requiredOf(t, "BinaryOperation") {
		for _, variant := range []string{strings.ToUpper(field), capitalize(field)} {
			if variant == field {
				continue
			}
			renamed := binaryRequest("add", "6", "3")
			renamed[variant] = renamed[field]
			delete(renamed, field)

			shadowed := binaryRequest("add", "6", "3")
			shadowed[variant] = "999"

			for label, request := range map[string]map[string]any{"renamed": renamed, "shadowed": shadowed} {
				_, recorder := exchangeOf(t, encode(t, request))
				if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "MALFORMED_INPUT" {
					t.Errorf("%q %s as %q: status %d, body %s", field, label, variant, recorder.Code, recorder.Body)
				}
			}
		}
	}
}

// Every code reachable, and no others: validation proves each response's code is
// declared, never that the declared set is exhausted.
func TestReachableErrorCodesAreExactlyTheSpecEnum(t *testing.T) {
	_, malformed := exchangeOf(t, encode(t, binaryRequest("add", "x", "1")))
	_, byZero := exchangeOf(t, encode(t, binaryRequest("divide", "1", "0")))
	_, irrational := exchangeOf(t, encode(t, binaryRequest("power", "2", "1/2")))

	reached := []string{errorCode(t, malformed), errorCode(t, byZero), errorCode(t, irrational)}
	declared := enumOf(t, "ErrorCode")
	sort.Strings(reached)
	sort.Strings(declared)
	if !reflect.DeepEqual(reached, declared) {
		t.Errorf("reachable codes %v, spec declares %v", reached, declared)
	}
}

// The spec names the methods it serves; every other method is refused, and the
// Allow header it advertises must be exactly that set.
func TestOnlyTheSpecifiedMethodsAreServed(t *testing.T) {
	served := servedMethods(t)
	refused := http.StatusMethodNotAllowed
	declared := contract.Paths.Find(specEndpoint).Post.Responses.Status(refused)
	if declared == nil {
		t.Fatalf("spec does not declare %d for an unserved method", refused)
	}
	allowed := declared.Value.Headers["Allow"].Value.Schema.Value.Const

	if want := strings.Join(served, ", "); allowed != want {
		t.Errorf("Allow advertises %v, but the spec serves %q", allowed, want)
	}
	for _, method := range []string{
		http.MethodGet, http.MethodPut, http.MethodPatch, http.MethodDelete,
		http.MethodOptions, http.MethodPost,
	} {
		if contains(served, method) {
			continue
		}
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(method, serverPrefix+specEndpoint, strings.NewReader("{}"))
		handler.ServeHTTP(recorder, request)
		if recorder.Code != refused {
			t.Errorf("%s: status %d, want %d", method, recorder.Code, refused)
		}
		if got := recorder.Header().Get("Allow"); got != allowed {
			t.Errorf("%s: Allow %q, want %v", method, got, allowed)
		}
		if recorder.Body.Len() != 0 {
			t.Errorf("%s: body %s, want none", method, recorder.Body)
		}
	}
}

// A browser reaches the endpoint only if the preflight grants its origin, so the
// grant is contract, not configuration. Its headers are read from the document.
func TestPreflightGrantsExactlyTheConfiguredOrigin(t *testing.T) {
	granted := preflightOf(t, allowedOrigin)
	if granted.Code != http.StatusNoContent {
		t.Errorf("preflight: status %d, want %d", granted.Code, http.StatusNoContent)
	}
	if granted.Body.Len() != 0 {
		t.Errorf("preflight: body %s, want none", granted.Body)
	}
	if got := granted.Header().Get("Access-Control-Allow-Origin"); got != allowedOrigin {
		t.Errorf("preflight: Allow-Origin %q, want %q", got, allowedOrigin)
	}
	for header, want := range preflightHeaders(t) {
		if got := granted.Header().Get(header); got != want {
			t.Errorf("preflight: %s %q, want %v", header, got, want)
		}
	}

	refused := preflightOf(t, strangerOrigin)
	if refused.Code != http.StatusNoContent {
		t.Errorf("stranger preflight: status %d, want %d", refused.Code, http.StatusNoContent)
	}
	if got := refused.Header().Get("Access-Control-Allow-Origin"); got != "" {
		t.Errorf("stranger preflight: granted %q, want no grant", got)
	}
}

// The grant rides on the calculation responses too — a preflight the browser
// cannot follow up on is no use — and Vary marks every one of them.
func TestCalculationResponsesCarryTheOriginPolicy(t *testing.T) {
	vary, required := preflightHeaders(t)["Vary"]
	if !required {
		t.Fatal("the spec does not require Vary; every response's grant turns on Origin")
	}
	success := binaryRequest("add", "1", "2")
	malformed := binaryRequest("add", "x", "2")
	for _, exchange := range []struct {
		name   string
		origin string
		body   map[string]any
		grant  string
	}{
		{"success from the configured origin", allowedOrigin, success, allowedOrigin},
		{"failure from the configured origin", allowedOrigin, malformed, allowedOrigin},
		{"success from a stranger", strangerOrigin, success, ""},
		{"same-origin call", "", success, ""},
	} {
		request := httptest.NewRequest(http.MethodPost, serverPrefix+specEndpoint, strings.NewReader(encode(t, exchange.body)))
		request.Header.Set("Content-Type", "application/json")
		if exchange.origin != "" {
			request.Header.Set("Origin", exchange.origin)
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, request)

		if got := recorder.Header().Get("Access-Control-Allow-Origin"); got != exchange.grant {
			t.Errorf("%s: Allow-Origin %q, want %q", exchange.name, got, exchange.grant)
		}
		if got := recorder.Header().Get("Vary"); got != vary {
			t.Errorf("%s: Vary %q, want %v", exchange.name, got, vary)
		}
	}
}

func servedMethods(t *testing.T) []string {
	t.Helper()
	var served []string
	for method, operation := range contract.Paths.Find(specEndpoint).Operations() {
		if operation != nil {
			served = append(served, method)
		}
	}
	if len(served) == 0 {
		t.Fatalf("the spec declares no operation on %s", specEndpoint)
	}
	sort.Strings(served)
	return served
}

// preflightHeaders is the grant the document requires of every preflight, read
// from the spec so tightening it there is enough to bind the handler.
func preflightHeaders(t *testing.T) map[string]any {
	t.Helper()
	options := contract.Paths.Find(specEndpoint).Options
	if options == nil {
		t.Fatalf("the spec declares no OPTIONS on %s", specEndpoint)
	}
	response := options.Responses.Status(http.StatusNoContent)
	if response == nil {
		t.Fatalf("the spec declares no %d preflight response", http.StatusNoContent)
	}
	required := make(map[string]any)
	for name, header := range response.Value.Headers {
		if header.Value.Required {
			required[name] = header.Value.Schema.Value.Const
		}
	}
	if len(required) == 0 {
		t.Fatal("the preflight response requires no headers")
	}
	return required
}

func preflightOf(t *testing.T, origin string) *httptest.ResponseRecorder {
	t.Helper()
	request := httptest.NewRequest(http.MethodOptions, serverPrefix+specEndpoint, nil)
	request.Header.Set("Origin", origin)
	request.Header.Set("Access-Control-Request-Method", http.MethodPost)
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return recorder
}

// The document describes one path. Everywhere else answers like an unserved
// method does — a status and no body — so no response is prose the generated
// client cannot read as the union.
func TestUnknownPathsAnswerWithoutABody(t *testing.T) {
	for _, path := range []string{
		serverPrefix + "/calculation",
		serverPrefix + "/calculations/1",
		serverPrefix,
		"/",
	} {
		recorder := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, path, strings.NewReader("{}"))
		request.Header.Set("Content-Type", "application/json")
		handler.ServeHTTP(recorder, request)

		if recorder.Code != http.StatusNotFound {
			t.Errorf("%s: status %d, want %d", path, recorder.Code, http.StatusNotFound)
		}
		if recorder.Body.Len() != 0 {
			t.Errorf("%s: body %s, want none", path, recorder.Body)
		}
	}
}

// The spec declares one media type for the request body. Declaring another, or
// none, is a boundary failure like any other — never a silently accepted body.
func TestTheRequestMediaTypeIsRequired(t *testing.T) {
	declared := mediaTypeOf(t)
	for _, accepted := range []string{declared, declared + "; charset=utf-8"} {
		if _, recorder := exchangeAs(t, accepted, encode(t, binaryRequest("add", "6", "3"))); recorder.Code != http.StatusOK {
			t.Errorf("%q: status %d, want 200", accepted, recorder.Code)
		}
	}
	for _, refused := range []string{"", "text/plain", "application/xml", "application/json-patch+json", "nonsense"} {
		_, recorder := exchangeAs(t, refused, encode(t, binaryRequest("add", "6", "3")))
		if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "MALFORMED_INPUT" {
			t.Errorf("%q: status %d, body %s", refused, recorder.Code, recorder.Body)
		}
	}
}

// A body too large to read is not a body that was read and found wanting. Both
// are MALFORMED_INPUT, but the message may not claim the service saw a
// calculation it never finished reading.
func TestAnOversizedBodyIsRefusedOnItsOwnTerms(t *testing.T) {
	oversized := `{"kind":"binary","operator":"add","left":"` + strings.Repeat("9", 70000) + `","right":"1"}`
	request, recorder := exchangeOf(t, oversized)

	if recorder.Code != http.StatusBadRequest || errorCode(t, recorder) != "MALFORMED_INPUT" {
		t.Fatalf("status %d, body %s", recorder.Code, recorder.Body)
	}
	if err := conforms(t, request, recorder); err != nil {
		t.Errorf("oversized body: %v\nbody: %s", err, recorder.Body)
	}
	message := errorMessage(t, recorder)
	if strings.Contains(message, "is not a calculation") {
		t.Errorf("message %q claims the body was read and rejected on its content", message)
	}
	if !strings.Contains(message, "65536") {
		t.Errorf("message %q does not name the limit it enforced", message)
	}

	// One byte under the cap is read, and rejected on its content instead.
	fits := `{"kind":"binary","operator":"add","left":"` + strings.Repeat("9", 60000) + `","right":"1"}`
	if _, recorder := exchangeOf(t, fits); recorder.Code != http.StatusOK {
		t.Errorf("a body within the cap: status %d, body %s", recorder.Code, recorder.Body)
	}
}

// Arbitrary bytes in, a conforming response out — every iteration validated
// against the schema.
func FuzzHandler(f *testing.F) {
	for _, seed := range []string{
		`{"kind":"binary","operator":"add","left":"0.1","right":"0.2"}`,
		`{"kind":"binary","operator":"divide","left":"1","right":"0"}`,
		`{"kind":"binary","operator":"add","left":"1"}`,
		`{"kind":"binary","operator":"add","left":"1","right":"2","LEFT":"9"}`,
		// The exponent is where a few bytes can ask for an unbounded answer, so the
		// seeds reach for the sizes and the roots the guard exists to refuse.
		`{"kind":"binary","operator":"power","left":"9","right":"1/2"}`,
		`{"kind":"binary","operator":"power","left":"2","right":"1/2"}`,
		`{"kind":"binary","operator":"power","left":"2","right":"99999999999"}`,
		`{"kind":"binary","operator":"power","left":"0","right":"-1"}`,
		`{"kind":"binary","operator":"power","left":"-8","right":"1/3"}`,
		`{"kind":"binary","operator":"power","left":"99999","right":"99999"}`,
		`{"kind":"binary","operator":"power","left":"1/99999","right":"-99999"}`,
		`{`, ``,
	} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, body string) {
		request, recorder := exchangeOf(t, body)
		if err := conforms(t, request, recorder); err != nil {
			t.Fatalf("response violates the spec: %v\nrequest: %q\nresponse: %s", err, body, recorder.Body)
		}
	})
}

func exchangeOf(t *testing.T, body string) (*http.Request, *httptest.ResponseRecorder) {
	t.Helper()
	return exchangeAs(t, mediaTypeOf(t), body)
}

func exchangeAs(t *testing.T, mediaType, body string) (*http.Request, *httptest.ResponseRecorder) {
	t.Helper()
	request := httptest.NewRequest(http.MethodPost, serverPrefix+specEndpoint, strings.NewReader(body))
	if mediaType != "" {
		request.Header.Set("Content-Type", mediaType)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return request, recorder
}

// mediaTypeOf is the one media type the document declares for the request body,
// so the handler is held to the spec's choice rather than to a literal here.
func mediaTypeOf(t *testing.T) string {
	t.Helper()
	content := route.Operation.RequestBody.Value.Content
	if len(content) != 1 {
		t.Fatalf("the spec declares %d request media types; this contract assumes one", len(content))
	}
	for mediaType := range content {
		return mediaType
	}
	return ""
}

func schemaOf(t *testing.T, name string) *openapi3.Schema {
	t.Helper()
	schema, declared := contract.Components.Schemas[name]
	if !declared {
		t.Fatalf("the spec declares no schema %q", name)
	}
	return schema.Value
}

func enumOf(t *testing.T, name string) []string {
	t.Helper()
	return asStrings(t, schemaOf(t, name).Enum)
}

func propertyEnum(t *testing.T, schema, property string) []string {
	t.Helper()
	declared, found := schemaOf(t, schema).Properties[property]
	if !found {
		t.Fatalf("%s declares no property %q", schema, property)
	}
	return asStrings(t, declared.Value.Enum)
}

func patternOf(t *testing.T, name string) string {
	t.Helper()
	pattern := schemaOf(t, name).Pattern
	if pattern == "" {
		t.Fatalf("%s declares no pattern", name)
	}
	return pattern
}

func requiredOf(t *testing.T, name string) []string {
	t.Helper()
	required := schemaOf(t, name).Required
	if len(required) == 0 {
		t.Fatalf("%s requires no fields", name)
	}
	return required
}

func asStrings(t *testing.T, values []any) []string {
	t.Helper()
	if len(values) == 0 {
		t.Fatal("the spec declares an empty enum")
	}
	strung := make([]string, 0, len(values))
	for _, value := range values {
		text, isString := value.(string)
		if !isString {
			t.Fatalf("enum member %v is not a string", value)
		}
		strung = append(strung, text)
	}
	return strung
}

func operationExamples(t *testing.T, content openapi3.Content) map[string]any {
	t.Helper()
	media, declared := content["application/json"]
	if !declared {
		t.Fatal("the spec declares no application/json content")
	}
	examples := make(map[string]any, len(media.Examples))
	for name, example := range media.Examples {
		examples[name] = example.Value.Value
	}
	return examples
}

func examplesFor(t *testing.T, status int) map[string]any {
	t.Helper()
	response := route.Operation.Responses.Status(status)
	if response == nil {
		t.Fatalf("the spec declares no %d response", status)
	}
	return operationExamples(t, response.Value.Content)
}

func responseExample(t *testing.T, status int, name string) any {
	t.Helper()
	example, found := examplesFor(t, status)[name]
	if !found {
		t.Fatalf("the spec has no %d example %q", status, name)
	}
	return example
}

func documentedCode(t *testing.T, example any) string {
	t.Helper()
	body, isObject := example.(map[string]any)
	if !isObject {
		t.Fatalf("example %v is not an object", example)
	}
	failure, isObject := body["error"].(map[string]any)
	if !isObject {
		t.Fatalf("example %v carries no error object", example)
	}
	return failure["code"].(string)
}

func binaryRequest(operator, left, right string) map[string]any {
	return map[string]any{"kind": "binary", "operator": operator, "left": left, "right": right}
}

func decode(t *testing.T, recorder *httptest.ResponseRecorder) map[string]any {
	t.Helper()
	var decoded map[string]any
	if err := json.Unmarshal(recorder.Body.Bytes(), &decoded); err != nil {
		t.Fatalf("response is not a JSON object: %s", recorder.Body)
	}
	return decoded
}

func encode(t *testing.T, value any) string {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("encode %v: %v", value, err)
	}
	return string(encoded)
}

func resultOf(t *testing.T, recorder *httptest.ResponseRecorder) (string, bool) {
	t.Helper()
	result, isString := decode(t, recorder)["result"].(string)
	return result, isString
}

func errorCode(t *testing.T, recorder *httptest.ResponseRecorder) string {
	t.Helper()
	failure, isObject := decode(t, recorder)["error"].(map[string]any)
	if !isObject {
		t.Fatalf("no error object in %s", recorder.Body)
	}
	code, isString := failure["code"].(string)
	if !isString {
		t.Fatalf("no error code in %s", recorder.Body)
	}
	return code
}

func errorMessage(t *testing.T, recorder *httptest.ResponseRecorder) string {
	t.Helper()
	failure, isObject := decode(t, recorder)["error"].(map[string]any)
	if !isObject {
		t.Fatalf("no error object in %s", recorder.Body)
	}
	message, isString := failure["message"].(string)
	if !isString {
		t.Fatalf("no error message in %s", recorder.Body)
	}
	return message
}

func capitalize(field string) string {
	return strings.ToUpper(field[:1]) + field[1:]
}

func contains(values []string, value string) bool {
	for _, candidate := range values {
		if candidate == value {
			return true
		}
	}
	return false
}

func check(t *testing.T, property any) {
	t.Helper()
	if err := quick.Check(property, nil); err != nil {
		t.Error(err)
	}
}

type validOperand string

func (validOperand) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(validOperand(generateOperand(r)))
}

type maybeOperand string

func (maybeOperand) Generate(r *rand.Rand, _ int) reflect.Value {
	if r.Intn(2) == 0 {
		return reflect.ValueOf(maybeOperand(generateOperand(r)))
	}
	alphabet := []rune("0123456789.-+eE/xX ٣一\t")
	garbage := make([]rune, r.Intn(12))
	for i := range garbage {
		garbage[i] = alphabet[r.Intn(len(alphabet))]
	}
	return reflect.ValueOf(maybeOperand(garbage))
}

// requestBody generates a documented request, then perturbs it in one of the
// ways a client gets a body wrong. Whether a candidate is valid is not decided
// here — the document decides, and the property checks the boundary agrees.
type requestBody map[string]any

func (requestBody) Generate(r *rand.Rand, _ int) reflect.Value {
	operators := []string{"add", "subtract", "multiply", "divide"}
	body := map[string]any{
		"kind":     "binary",
		"operator": operators[r.Intn(len(operators))],
		"left":     generateOperand(r),
		"right":    generateOperand(r),
	}
	switch r.Intn(9) {
	case 0: // left as generated — a request the document admits
	case 1:
		body["operator"] = randomWord(r)
	case 2:
		body["kind"] = randomWord(r)
	case 3:
		for field := range body { // map order is unspecified, so this drops an arbitrary one
			delete(body, field)
			break
		}
	case 4:
		body[randomWord(r)] = "1"
	case 5:
		body["left"] = randomWord(r)
	case 6:
		body["right"] = r.Intn(1000) // a JSON number, which is not an operand string
	case 7:
		body["left"] = nil
	case 8:
		body["right"] = generateOperand(r) + "e5"
	}
	return reflect.ValueOf(requestBody(body))
}

func randomWord(r *rand.Rand) string {
	word := make([]byte, 1+r.Intn(8))
	for i := range word {
		word[i] = byte('a' + r.Intn(26))
	}
	return string(word)
}

type unknownName string

func (unknownName) Generate(r *rand.Rand, _ int) reflect.Value {
	name := make([]byte, 1+r.Intn(8))
	for i := range name {
		name[i] = byte('A' + r.Intn(58))
	}
	return reflect.ValueOf(unknownName(name))
}

func generateOperand(r *rand.Rand) string {
	var operand strings.Builder
	if r.Intn(2) == 0 {
		operand.WriteByte('-')
	}
	writeDigits(&operand, r, 1+r.Intn(3))
	switch r.Intn(3) {
	case 0:
		operand.WriteByte('.')
		writeDigits(&operand, r, 1+r.Intn(3))
	case 1:
		operand.WriteByte('/')
		operand.WriteByte(byte('1' + r.Intn(9)))
		writeDigits(&operand, r, r.Intn(2))
	}
	return operand.String()
}

func writeDigits(operand *strings.Builder, r *rand.Rand, count int) {
	for i := 0; i < count; i++ {
		operand.WriteByte(byte('0' + r.Intn(10)))
	}
}
