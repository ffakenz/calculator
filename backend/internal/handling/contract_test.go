package handling_test

import (
	"encoding/json"
	"math/rand"
	"net/http"
	"net/http/httptest"
	"reflect"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"
	"testing/quick"

	"github.com/ffakenz/calculator/backend/internal/handling"
	"github.com/ffakenz/calculator/backend/internal/service"
)

const (
	operatorEnum  = "components.schemas.Operator.enum"
	kindEnum      = "components.schemas.BinaryOperation.properties.kind.enum"
	errorCodeEnum = "components.schemas.ErrorCode.enum"
	decimalRegex  = "components.schemas.DecimalString.pattern"
	rationalRegex = "components.schemas.RationalString.pattern"
)

var handler = handling.NewHandler(service.New())

func TestSpecExamplesReplayThroughTheHandler(t *testing.T) {
	replay := []struct {
		requestExample  string
		request         map[string]any
		status          int
		responseExample string
	}{
		{requestExample: "divide", status: 200, responseExample: "success-nonterminating"},
		{requestExample: "add-decimals", status: 200, responseExample: "success"},
		{request: binaryRequest(t, "divide", "1", "0"), status: 200, responseExample: "division-by-zero"},
		{request: binaryRequest(t, "add", "x", "1"), status: 400, responseExample: "malformed"},
	}
	for _, example := range replay {
		request := example.request
		if example.requestExample != "" {
			request = contract.object(t, requestExamples(t)+"."+example.requestExample+".value")
		}
		expected := contract.object(t, responseExamples(t, example.status)+"."+example.responseExample+".value")

		status, body := post(t, canonical(t, request))

		if status != example.status {
			t.Errorf("%s: status %d, want %d", example.responseExample, status, example.status)
		}
		if got := canonical(t, decode(t, body)); got != canonical(t, expected) {
			t.Errorf("%s: body %s, want %s", example.responseExample, got, canonical(t, expected))
		}
	}
}

func TestSpecOperatorsAreAcceptedAndOthersAreNot(t *testing.T) {
	for _, operator := range contract.list(t, operatorEnum) {
		status, body := post(t, canonical(t, binaryRequest(t, operator, "6", "3")))
		if status != http.StatusOK || decode(t, body)["ok"] != true {
			t.Errorf("operator %q: status %d, body %s", operator, status, body)
		}
	}

	known := contract.list(t, operatorEnum)
	rejected := func(name unknownName) bool {
		if contains(known, string(name)) {
			return true
		}
		status, body := post(t, canonical(t, binaryRequest(t, string(name), "6", "3")))
		return status == http.StatusBadRequest && errorCode(t, body) == "MALFORMED_INPUT"
	}
	check(t, rejected)
}

func TestSpecKindIsTheOnlyAcceptedDiscriminant(t *testing.T) {
	known := contract.list(t, kindEnum)
	for _, kind := range known {
		request := binaryRequest(t, "add", "6", "3")
		request["kind"] = kind
		if status, _ := post(t, canonical(t, request)); status != http.StatusOK {
			t.Errorf("kind %q: status %d, want 200", kind, status)
		}
	}

	rejected := func(name unknownName) bool {
		if contains(known, string(name)) {
			return true
		}
		request := binaryRequest(t, "add", "6", "3")
		request["kind"] = string(name)
		status, body := post(t, canonical(t, request))
		return status == http.StatusBadRequest && errorCode(t, body) == "MALFORMED_INPUT"
	}
	check(t, rejected)
}

func TestOperandsAreAcceptedExactlyOnTheSpecPattern(t *testing.T) {
	grammar := regexp.MustCompile(contract.scalar(t, decimalRegex))
	agrees := func(left, right maybeDecimal) bool {
		status, body := post(t, canonical(t, binaryRequest(t, "add", string(left), string(right))))
		if grammar.MatchString(string(left)) && grammar.MatchString(string(right)) {
			return status == http.StatusOK
		}
		return status == http.StatusBadRequest && errorCode(t, body) == "MALFORMED_INPUT"
	}
	check(t, agrees)
}

func TestResultsMatchTheSpecRationalPattern(t *testing.T) {
	grammar := regexp.MustCompile(contract.scalar(t, rationalRegex))
	operators := contract.list(t, operatorEnum)
	renders := func(left, right decimalOperand) bool {
		for _, operator := range operators {
			status, body := post(t, canonical(t, binaryRequest(t, operator, string(left), string(right))))
			if status != http.StatusOK {
				return false
			}
			response := decode(t, body)
			if response["ok"] != true {
				continue
			}
			result, isString := response["result"].(string)
			if !isString || !grammar.MatchString(result) {
				return false
			}
		}
		return true
	}
	check(t, renders)
}

func TestDecodingIsStrict(t *testing.T) {
	if additional := contract.scalar(t, "components.schemas.BinaryOperation.additionalProperties"); additional != "false" {
		t.Fatalf("spec allows additional properties (%s); this test assumes strict decoding", additional)
	}
	for _, field := range contract.list(t, "components.schemas.BinaryOperation.required") {
		request := binaryRequest(t, "add", "6", "3")
		delete(request, field)
		status, body := post(t, canonical(t, request))
		if status != http.StatusBadRequest || errorCode(t, body) != "MALFORMED_INPUT" {
			t.Errorf("without %q: status %d, body %s", field, status, body)
		}
	}

	rejected := func(field unknownName) bool {
		request := binaryRequest(t, "add", "6", "3")
		if _, known := request[string(field)]; known {
			return true
		}
		request[string(field)] = "1"
		status, body := post(t, canonical(t, request))
		return status == http.StatusBadRequest && errorCode(t, body) == "MALFORMED_INPUT"
	}
	check(t, rejected)

	// The body is one calculation, so anything following it is not the contract.
	one := canonical(t, binaryRequest(t, "add", "6", "3"))
	for _, body := range []string{one + one, one + " garbage"} {
		status, response := post(t, body)
		if status != http.StatusBadRequest || errorCode(t, response) != "MALFORMED_INPUT" {
			t.Errorf("trailing content: status %d, body %s", status, response)
		}
	}
}

// The spec names its fields exactly; a case variant is a different name, and
// encoding/json's case-insensitive struct matching would otherwise accept one —
// or let it overwrite the field it shadows.
func TestFieldNamesAreMatchedExactly(t *testing.T) {
	required := contract.list(t, "components.schemas.BinaryOperation.required")
	for _, field := range required {
		for _, variant := range []string{strings.ToUpper(field), capitalize(field)} {
			if variant == field {
				continue
			}
			renamed := binaryRequest(t, "add", "6", "3")
			renamed[variant] = renamed[field]
			delete(renamed, field)
			status, body := post(t, canonical(t, renamed))
			if status != http.StatusBadRequest || errorCode(t, body) != "MALFORMED_INPUT" {
				t.Errorf("%q renamed to %q: status %d, body %s", field, variant, status, body)
			}

			shadowed := binaryRequest(t, "add", "6", "3")
			shadowed[variant] = "999"
			status, body = post(t, canonical(t, shadowed))
			if status != http.StatusBadRequest || errorCode(t, body) != "MALFORMED_INPUT" {
				t.Errorf("%q shadowed by %q: status %d, body %s", field, variant, status, body)
			}
		}
	}
}

func TestResponsesCarryTheSpecifiedMediaType(t *testing.T) {
	for _, status := range []int{http.StatusOK, http.StatusBadRequest} {
		declared := contract.children(t, response(t, status)+".content")
		if len(declared) != 1 {
			t.Fatalf("%d declares %d media types; this test assumes one", status, len(declared))
		}
		body := canonical(t, binaryRequest(t, "add", "6", "3"))
		if status == http.StatusBadRequest {
			body = "not a calculation"
		}
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodPost, endpoint(t), strings.NewReader(body)))
		if recorder.Code != status {
			t.Fatalf("status %d, want %d", recorder.Code, status)
		}
		if got := recorder.Header().Get("Content-Type"); got != declared[0] {
			t.Errorf("%d: Content-Type %q, want %q", status, got, declared[0])
		}
	}
}

func TestResponsesCarryExactlyTheSpecifiedKeys(t *testing.T) {
	_, body := post(t, canonical(t, binaryRequest(t, "add", "6", "3")))
	success := decode(t, body)
	assertKeys(t, success, contract.list(t, "components.schemas.SuccessResponse.required"))
	if ok := success["ok"]; ok != parseFlow(contract.scalar(t, "components.schemas.SuccessResponse.properties.ok.const")) {
		t.Errorf("success ok = %v, want the spec's const", ok)
	}

	_, body = post(t, canonical(t, binaryRequest(t, "divide", "1", "0")))
	failure := decode(t, body)
	assertKeys(t, failure, contract.list(t, "components.schemas.ErrorResponse.required"))
	if ok := failure["ok"]; ok != parseFlow(contract.scalar(t, "components.schemas.ErrorResponse.properties.ok.const")) {
		t.Errorf("failure ok = %v, want the spec's const", ok)
	}
	nested, isObject := failure["error"].(map[string]any)
	if !isObject {
		t.Fatalf("error is not an object: %s", body)
	}
	assertKeys(t, nested, contract.list(t, "components.schemas.Error.required"))
}

func TestReachableErrorCodesAreExactlyTheSpecEnum(t *testing.T) {
	_, malformed := post(t, canonical(t, binaryRequest(t, "add", "x", "1")))
	_, byZero := post(t, canonical(t, binaryRequest(t, "divide", "1", "0")))

	reached := []string{errorCode(t, malformed), errorCode(t, byZero)}
	declared := contract.list(t, errorCodeEnum)
	sort.Strings(reached)
	sort.Strings(declared)
	if !reflect.DeepEqual(reached, declared) {
		t.Errorf("reachable codes %v, spec declares %v", reached, declared)
	}
}

func TestOnlyTheSpecifiedMethodIsServed(t *testing.T) {
	served := contract.children(t, "paths."+specPathKey(t))
	if !reflect.DeepEqual(served, []string{"post"}) {
		t.Fatalf("spec declares operations %v; this test assumes only post", served)
	}
	refused := http.StatusMethodNotAllowed
	if !contains(contract.children(t, "paths."+specPathKey(t)+".post.responses"), strconv.Itoa(refused)) {
		t.Fatalf("spec does not declare %d for an unserved method", refused)
	}
	allowed := contract.scalar(t, response(t, refused)+".headers.Allow.schema.const")

	body := canonical(t, binaryRequest(t, "add", "6", "3"))
	for _, method := range []string{http.MethodGet, http.MethodPut, http.MethodPatch, http.MethodDelete} {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(method, endpoint(t), strings.NewReader(body)))
		if recorder.Code != refused {
			t.Errorf("%s: status %d, want %d", method, recorder.Code, refused)
		}
		if got := recorder.Header().Get("Allow"); got != allowed {
			t.Errorf("%s: Allow %q, want %q", method, got, allowed)
		}
		if recorder.Body.Len() != 0 {
			t.Errorf("%s: body %s, want none", method, recorder.Body.Bytes())
		}
	}
}

func FuzzHandler(f *testing.F) {
	f.Add(`{"kind":"binary","operator":"add","left":"0.1","right":"0.2"}`)
	f.Add(`{"kind":"binary","operator":"divide","left":"1","right":"0"}`)
	f.Add(`{"kind":"binary","operator":"add","left":"1"}`)
	f.Add(`{`)
	f.Add(``)
	f.Fuzz(func(t *testing.T, body string) {
		status, raw := post(t, body)
		if status != http.StatusOK && status != http.StatusBadRequest {
			t.Fatalf("status %d for %q", status, body)
		}
		response := decode(t, raw)
		ok, isBool := response["ok"].(bool)
		if !isBool {
			t.Fatalf("no ok discriminant in %s", raw)
		}
		if ok {
			assertKeys(t, response, contract.list(t, "components.schemas.SuccessResponse.required"))
			return
		}
		assertKeys(t, response, contract.list(t, "components.schemas.ErrorResponse.required"))
		if !contains(contract.list(t, errorCodeEnum), errorCode(t, raw)) {
			t.Fatalf("undeclared error code in %s", raw)
		}
	})
}

func specPathKey(t *testing.T) string {
	t.Helper()
	declared := contract.children(t, "paths")
	if len(declared) != 1 {
		t.Fatalf("spec declares %d paths; this suite assumes one", len(declared))
	}
	return declared[0]
}

func endpoint(t *testing.T) string {
	t.Helper()
	return contract.scalar(t, "servers.url") + specPathKey(t)
}

func requestExamples(t *testing.T) string {
	t.Helper()
	return "paths." + specPathKey(t) + ".post.requestBody.content.application/json.examples"
}

func response(t *testing.T, status int) string {
	t.Helper()
	return "paths." + specPathKey(t) + ".post.responses." + strconv.Itoa(status)
}

func responseExamples(t *testing.T, status int) string {
	t.Helper()
	return response(t, status) + ".content.application/json.examples"
}

func send(t *testing.T, method, body string) (int, []byte) {
	t.Helper()
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, httptest.NewRequest(method, endpoint(t), strings.NewReader(body)))
	return recorder.Code, recorder.Body.Bytes()
}

func post(t *testing.T, body string) (int, []byte) {
	t.Helper()
	return send(t, http.MethodPost, body)
}

func binaryRequest(t *testing.T, operator, left, right string) map[string]any {
	t.Helper()
	kinds := contract.list(t, kindEnum)
	return map[string]any{"kind": kinds[0], "operator": operator, "left": left, "right": right}
}

func decode(t *testing.T, body []byte) map[string]any {
	t.Helper()
	var decoded map[string]any
	if err := json.Unmarshal(body, &decoded); err != nil {
		t.Fatalf("response is not a JSON object: %s", body)
	}
	return decoded
}

func canonical(t *testing.T, value any) string {
	t.Helper()
	encoded, err := json.Marshal(value)
	if err != nil {
		t.Fatalf("encode %v: %v", value, err)
	}
	return string(encoded)
}

func errorCode(t *testing.T, body []byte) string {
	t.Helper()
	nested, isObject := decode(t, body)["error"].(map[string]any)
	if !isObject {
		t.Fatalf("no error object in %s", body)
	}
	code, isString := nested["code"].(string)
	if !isString {
		t.Fatalf("no error code in %s", body)
	}
	return code
}

func assertKeys(t *testing.T, object map[string]any, required []string) {
	t.Helper()
	keys := make([]string, 0, len(object))
	for key := range object {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	expected := append([]string(nil), required...)
	sort.Strings(expected)
	if !reflect.DeepEqual(keys, expected) {
		t.Errorf("keys %v, spec requires exactly %v", keys, expected)
	}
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

type decimalOperand string

func (decimalOperand) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(decimalOperand(generateDecimal(r)))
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
