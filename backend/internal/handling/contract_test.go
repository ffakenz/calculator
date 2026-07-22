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
)

var (
	handler = handling.NewHandler(service.New())

	// contract is docs/api-spec.yml, the oracle every assertion below reads.
	// Loaded once: a spec that does not parse or does not satisfy OpenAPI is a
	// failure of the contract itself, before any handler is exercised.
	contract = mustLoadContract()

	// route is built directly from the document rather than through
	// routers/gorillamux: one path and one method do not justify importing a
	// router into a service that deliberately has none (ADR 9).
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

// conforms validates an exchange against the whole schema — every constraint in
// the document, not the subset someone remembered to assert.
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
		"division-by-zero": binaryRequest("divide", "1", "0"),
		"malformed":        binaryRequest("add", "x", "1"),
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

// Schema validation proves a response conforms; it cannot prove the boundary
// accepts exactly what the spec admits. That is this property's job.
func TestOperandsAreAcceptedExactlyOnTheSpecPattern(t *testing.T) {
	grammar := regexp.MustCompile(patternOf(t, "DecimalString"))
	check(t, func(left, right maybeDecimal) bool {
		_, recorder := exchangeOf(t, encode(t, binaryRequest("add", string(left), string(right))))
		if grammar.MatchString(string(left)) && grammar.MatchString(string(right)) {
			return recorder.Code == http.StatusOK
		}
		return recorder.Code == http.StatusBadRequest && errorCode(t, recorder) == "MALFORMED_INPUT"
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

// The spec names its fields exactly; a case variant is a different name, and
// encoding/json's case-insensitive struct matching would otherwise accept one —
// or let it overwrite the field it shadows.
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

// Both codes reachable, and no others: validation proves each response's code is
// declared, never that the declared set is exhausted.
func TestReachableErrorCodesAreExactlyTheSpecEnum(t *testing.T) {
	_, malformed := exchangeOf(t, encode(t, binaryRequest("add", "x", "1")))
	_, byZero := exchangeOf(t, encode(t, binaryRequest("divide", "1", "0")))

	reached := []string{errorCode(t, malformed), errorCode(t, byZero)}
	declared := enumOf(t, "ErrorCode")
	sort.Strings(reached)
	sort.Strings(declared)
	if !reflect.DeepEqual(reached, declared) {
		t.Errorf("reachable codes %v, spec declares %v", reached, declared)
	}
}

func TestOnlyTheSpecifiedMethodIsServed(t *testing.T) {
	item := contract.Paths.Find(specEndpoint)
	for method, operation := range item.Operations() {
		if operation != nil && method != http.MethodPost {
			t.Fatalf("spec declares %s; this test assumes POST alone", method)
		}
	}
	refused, declared := http.StatusMethodNotAllowed, item.Post.Responses.Status(http.StatusMethodNotAllowed)
	if declared == nil {
		t.Fatalf("spec does not declare %d for an unserved method", refused)
	}
	allowed := declared.Value.Headers["Allow"].Value.Schema.Value.Const

	for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodPatch, http.MethodDelete} {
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

// Arbitrary bytes in, a conforming response out — every iteration checked
// against the whole schema, not a hand-written shape assertion (ADR 9).
func FuzzHandler(f *testing.F) {
	for _, seed := range []string{
		`{"kind":"binary","operator":"add","left":"0.1","right":"0.2"}`,
		`{"kind":"binary","operator":"divide","left":"1","right":"0"}`,
		`{"kind":"binary","operator":"add","left":"1"}`,
		`{"kind":"binary","operator":"add","left":"1","right":"2","LEFT":"9"}`,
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
	request := httptest.NewRequest(http.MethodPost, serverPrefix+specEndpoint, strings.NewReader(body))
	request.Header.Set("Content-Type", "application/json")
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	return request, recorder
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

type maybeDecimal string

func (maybeDecimal) Generate(r *rand.Rand, _ int) reflect.Value {
	if r.Intn(2) == 0 {
		return reflect.ValueOf(maybeDecimal(generateDecimal(r)))
	}
	alphabet := []rune("0123456789.-+eE/xX ٣一\t")
	garbage := make([]rune, r.Intn(12))
	for i := range garbage {
		garbage[i] = alphabet[r.Intn(len(alphabet))]
	}
	return reflect.ValueOf(maybeDecimal(garbage))
}

type unknownName string

func (unknownName) Generate(r *rand.Rand, _ int) reflect.Value {
	name := make([]byte, 1+r.Intn(8))
	for i := range name {
		name[i] = byte('A' + r.Intn(58))
	}
	return reflect.ValueOf(unknownName(name))
}

func generateDecimal(r *rand.Rand) string {
	var decimal strings.Builder
	if r.Intn(2) == 0 {
		decimal.WriteByte('-')
	}
	writeDigits(&decimal, r, 1+r.Intn(3))
	if r.Intn(2) == 0 {
		decimal.WriteByte('.')
		writeDigits(&decimal, r, 1+r.Intn(3))
	}
	return decimal.String()
}

func writeDigits(decimal *strings.Builder, r *rand.Rand, count int) {
	for i := 0; i < count; i++ {
		decimal.WriteByte(byte('0' + r.Intn(10)))
	}
}
