package domain_test

import (
	"math/rand"
	"reflect"
	"testing"
	"testing/quick"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

var (
	add      = operator("add")
	subtract = operator("subtract")
	multiply = operator("multiply")
	divide   = operator("divide")

	zero = number("0")
	one  = number("1")
)

type anyNumber struct{ n domain.Number }

func (anyNumber) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(anyNumber{n: number(generateOperand(r))})
}

type anyCalculation struct{ c domain.Calculation }

func (anyCalculation) Generate(r *rand.Rand, _ int) reflect.Value {
	operators := []domain.Operator{add, subtract, multiply, divide}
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
				firstFailure.Code == domain.DivisionByZero &&
				secondFailure.Code == domain.DivisionByZero
		}
		return secondIsResult && first.String() == second.String()
	}
	check(t, total)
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
