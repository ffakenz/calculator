package domain_test

import (
	"math/rand"
	"reflect"
	"strconv"
	"strings"
	"testing"
	"testing/quick"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

var (
	add      = operator("add")
	subtract = operator("subtract")
	multiply = operator("multiply")
	divide   = operator("divide")
	power    = operator("power")

	zero = number("0")
	one  = number("1")
)

// A whole exponent small enough that the powers it asks for stay cheap; the large
// ones are the size guard's business, and FuzzHandler's.
type smallExponent int

func (smallExponent) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(smallExponent(r.Intn(9) - 4))
}

// A root index, the q in x^(1/q).
type rootIndex int

func (rootIndex) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(rootIndex(2 + r.Intn(5)))
}

func whole(n int) domain.Number { return number(strconv.Itoa(n)) }

func reciprocal(n rootIndex) domain.Number { return number("1/" + strconv.Itoa(int(n))) }

type anyNumber struct{ n domain.Number }

func (anyNumber) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(anyNumber{n: number(generateOperand(r))})
}

type anyCalculation struct{ c domain.Calculation }

func (anyCalculation) Generate(r *rand.Rand, _ int) reflect.Value {
	operators := []domain.Operator{add, subtract, multiply, divide, power}
	right := generateOperand(r)
	if r.Intn(4) == 0 {
		right = "0"
	}
	calculation := domain.NewBinary(operators[r.Intn(len(operators))], number(generateOperand(r)), number(right))
	return reflect.ValueOf(anyCalculation{c: calculation})
}

func TestAdditionAndMultiplicationCommute(t *testing.T) {
	commutes := func(a, b anyNumber) bool {
		return same(apply(add, a.n, b.n), apply(add, b.n, a.n)) &&
			same(apply(multiply, a.n, b.n), apply(multiply, b.n, a.n))
	}
	check(t, commutes)
}

func TestAdditionAndMultiplicationAssociate(t *testing.T) {
	associates := func(a, b, c anyNumber) bool {
		return same(apply(add, apply(add, a.n, b.n), c.n), apply(add, a.n, apply(add, b.n, c.n))) &&
			same(apply(multiply, apply(multiply, a.n, b.n), c.n), apply(multiply, a.n, apply(multiply, b.n, c.n)))
	}
	check(t, associates)
}

func TestZeroAndOneAreIdentities(t *testing.T) {
	identity := func(a anyNumber) bool {
		return same(apply(add, a.n, zero), a.n) && same(apply(multiply, a.n, one), a.n)
	}
	check(t, identity)
}

func TestSubtractionInvertsAddition(t *testing.T) {
	inverts := func(a, b anyNumber) bool {
		return same(apply(subtract, apply(add, a.n, b.n), b.n), a.n) &&
			same(apply(subtract, a.n, a.n), zero)
	}
	check(t, inverts)
}

func TestMultiplicationDistributesOverAddition(t *testing.T) {
	distributes := func(a, b, c anyNumber) bool {
		return same(
			apply(multiply, a.n, apply(add, b.n, c.n)),
			apply(add, apply(multiply, a.n, b.n), apply(multiply, a.n, c.n)),
		)
	}
	check(t, distributes)
}

func TestDivisionInvertsMultiplicationAwayFromZero(t *testing.T) {
	inverts := func(a, b anyNumber) bool {
		if same(b.n, zero) {
			return true
		}
		return same(apply(multiply, apply(divide, a.n, b.n), b.n), a.n)
	}
	check(t, inverts)
}

func TestDivisionByZeroIsATypedDomainFailure(t *testing.T) {
	fails := func(a anyNumber) bool {
		_, failure, isResult := domain.Evaluate(domain.NewBinary(divide, a.n, zero))
		return !isResult && failure.Code == domain.DivisionByZero
	}
	check(t, fails)
}

// A calculator chains: the result of one calculation is the left operand of the
// next. ADR 10 is that claim, and this is it as a property.
func TestEveryResultIsAValidOperand(t *testing.T) {
	chainable := func(c anyCalculation) bool {
		result, _, isResult := domain.Evaluate(c.c)
		if !isResult {
			return true
		}
		_, ok := domain.ParseOperand(result.String())
		return ok
	}
	check(t, chainable)
}

func TestEvaluationIsTotalAndReferentiallyTransparent(t *testing.T) {
	total := func(c anyCalculation) bool {
		first, firstFailure, firstIsResult := domain.Evaluate(c.c)
		second, secondFailure, secondIsResult := domain.Evaluate(c.c)
		if !firstIsResult {
			return !secondIsResult &&
				firstFailure.Code == secondFailure.Code &&
				isDomainFailure(firstFailure.Code)
		}
		return secondIsResult && first.String() == second.String()
	}
	check(t, total)
}

// The only failures evaluation may produce: a division with no answer, and an exact
// result the rational domain cannot spell (ADR 14). A boundary code reaching here
// would mean the domain had started rejecting input, which is not its job.
func isDomainFailure(code domain.ErrorCode) bool {
	return code == domain.DivisionByZero || code == domain.UnrepresentableResult
}

func TestRaisingToZeroAndOneAreIdentities(t *testing.T) {
	identity := func(a anyNumber) bool {
		return same(apply(power, a.n, one), a.n) && same(apply(power, a.n, zero), one)
	}
	check(t, identity)
}

// x^(a+b) = x^a · x^b over the whole numbers — the law that makes the keypad's x²
// and 1/x mean what they say, since they are x^2 and x^-1.
func TestExponentsAddWhenPowersMultiply(t *testing.T) {
	adds := func(a anyNumber, first, second smallExponent) bool {
		if same(a.n, zero) {
			return true
		}
		return same(
			apply(power, a.n, whole(int(first)+int(second))),
			apply(multiply, apply(power, a.n, whole(int(first))), apply(power, a.n, whole(int(second)))),
		)
	}
	check(t, adds)
}

// The root is exact or it is refused — the whole of ADR 14's promise. Whenever
// x^(1/q) answers, raising that answer back by q reproduces x exactly.
func TestAnExactRootRaisedBackReproducesItsInput(t *testing.T) {
	exact := func(a anyNumber, q rootIndex) bool {
		root, failure, isResult := domain.Evaluate(domain.NewBinary(power, a.n, reciprocal(q)))
		if !isResult {
			return failure.Code == domain.UnrepresentableResult
		}
		return same(apply(power, root, whole(int(q))), a.n)
	}
	check(t, exact)
}

// The direction the previous property cannot see: a value that *is* a perfect q-th
// power must be recognised as one. An integer root that floored by a single unit
// would still satisfy the property above by refusing everything.
func TestAPerfectPowerIsRecognisedAsOne(t *testing.T) {
	recognised := func(a anyNumber, q rootIndex) bool {
		raised := apply(power, a.n, whole(int(q)))
		root, _, isResult := domain.Evaluate(domain.NewBinary(power, raised, reciprocal(q)))
		// An even root cannot carry a sign back, so the root is compared by what it
		// raises to rather than against the operand it came from.
		return isResult && same(apply(power, root, whole(int(q))), raised)
	}
	check(t, recognised)
}

func TestZeroToANegativePowerIsDivisionByZero(t *testing.T) {
	fails := func(q rootIndex) bool {
		_, failure, isResult := domain.Evaluate(domain.NewBinary(power, zero, whole(-int(q))))
		return !isResult && failure.Code == domain.DivisionByZero
	}
	check(t, fails)
}

// The guard bounds growth, not size. Raising to the first power hands back the operand
// the boundary already accepted, so it has to answer wherever multiply would — the
// operand here is deliberately longer than the bound the guard compares against, which
// is exactly where refusing it would make power the less total of the two.
func TestTheFirstPowerAnswersForAnyOperandTheBoundaryAccepts(t *testing.T) {
	operand := number("0." + strings.Repeat("1", 45000))
	unchanged, failure, isResult := domain.Evaluate(domain.NewBinary(power, operand, one))
	if !isResult || unchanged.String() != operand.String() {
		t.Errorf("x^1 refused (%v), want the operand back unchanged", failure)
	}
	if _, failure, isResult := domain.Evaluate(domain.NewBinary(power, operand, whole(-1))); !isResult {
		t.Errorf("x^-1 refused (%v), want the reciprocal", failure)
	}
	if _, _, isResult := domain.Evaluate(domain.NewBinary(power, operand, whole(2))); isResult {
		t.Error("x^2 answered for an operand this size, want it refused as too large")
	}
}

// The guard that keeps a nine-byte exponent from buying a gigabyte of numerator.
// It is a refusal, not a slow answer: nothing is multiplied before the size is known.
func TestAnOversizedPowerIsRefusedRatherThanComputed(t *testing.T) {
	_, failure, isResult := domain.Evaluate(domain.NewBinary(power, number("2"), number("99999999999")))
	if isResult || failure.Code != domain.UnrepresentableResult {
		t.Errorf("2^99999999999: failure %v, isResult %v, want UNREPRESENTABLE_RESULT", failure, isResult)
	}
}

func TestDecimalArithmeticIsExact(t *testing.T) {
	exact := []struct {
		left     string
		operator domain.Operator
		right    string
		expected string
	}{
		{"0.1", add, "0.2", "3/10"},
		{"22", divide, "7", "22/7"},
		{"1", divide, "3", "1/3"},
		{"0.3", subtract, "0.1", "1/5"},
		{"9", power, "1/2", "3"},
		{"8", power, "1/3", "2"},
		{"5", power, "-1", "1/5"},
		{"2/3", power, "2", "4/9"},
		{"0.25", power, "1/2", "1/2"},
		{"-8", power, "1/3", "-2"},
	}
	for _, calculation := range exact {
		result, failure, isResult := domain.Evaluate(
			domain.NewBinary(calculation.operator, number(calculation.left), number(calculation.right)),
		)
		if !isResult || result.String() != calculation.expected {
			t.Errorf("%s ? %s = %q (%v), want %q",
				calculation.left, calculation.right, result.String(), failure, calculation.expected)
		}
	}
}

func check(t *testing.T, property any) {
	t.Helper()
	if err := quick.Check(property, nil); err != nil {
		t.Error(err)
	}
}

func apply(o domain.Operator, left, right domain.Number) domain.Number {
	result, failure, isResult := domain.Evaluate(domain.NewBinary(o, left, right))
	if !isResult {
		panic(failure)
	}
	return result
}

func same(a, b domain.Number) bool { return a.String() == b.String() }

func operator(name string) domain.Operator {
	o, ok := domain.ParseOperator(name)
	if !ok {
		panic("no such operator: " + name)
	}
	return o
}

func number(operand string) domain.Number {
	n, ok := domain.ParseOperand(operand)
	if !ok {
		panic("not an operand: " + operand)
	}
	return n
}
