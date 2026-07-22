package domain_test

import (
	"math/big"
	"math/rand"
	"reflect"
	"strings"
	"testing"
	"testing/quick"

	"github.com/ffakenz/calculator/backend/internal/domain"
)

type operand string

func (operand) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(operand(generateOperand(r)))
}

// generateOperand spells a number all three ways the grammar admits (ADR 10):
// an integer, a decimal, and an exact rational.
func generateOperand(r *rand.Rand) string {
	var b strings.Builder
	if r.Intn(2) == 0 {
		b.WriteByte('-')
	}
	writeDigits(&b, r, 1+r.Intn(4))
	switch r.Intn(3) {
	case 0:
		b.WriteByte('.')
		writeDigits(&b, r, 1+r.Intn(4))
	case 1:
		b.WriteByte('/')
		b.WriteByte(byte('1' + r.Intn(9)))
		writeDigits(&b, r, r.Intn(3))
	}
	return b.String()
}

func writeDigits(b *strings.Builder, r *rand.Rand, n int) {
	for i := 0; i < n; i++ {
		b.WriteByte(byte('0' + r.Intn(10)))
	}
}

type notOperand string

var corruptions = []func(*rand.Rand, string) string{
	func(_ *rand.Rand, s string) string { return s + "/0" },
	func(_ *rand.Rand, s string) string { return s + "/02" },
	func(_ *rand.Rand, s string) string { return "/" + s },
	func(_ *rand.Rand, s string) string { return s + "e5" },
	func(_ *rand.Rand, s string) string { return "0x" + s },
	func(_ *rand.Rand, s string) string { return s + "." },
	func(_ *rand.Rand, s string) string { return "+" + s },
	func(_ *rand.Rand, s string) string { return " " + s },
	func(_ *rand.Rand, s string) string { return "" },
	func(r *rand.Rand, s string) string {
		at := r.Intn(len(s) + 1)
		return s[:at] + string(rune('a'+r.Intn(26))) + s[at:]
	},
}

func (notOperand) Generate(r *rand.Rand, _ int) reflect.Value {
	corrupt := corruptions[r.Intn(len(corruptions))]
	return reflect.ValueOf(notOperand(corrupt(r, generateOperand(r))))
}

func TestParseOperandAcceptsTheOperandGrammar(t *testing.T) {
	accepts := func(o operand) bool {
		_, ok := domain.ParseOperand(string(o))
		return ok
	}
	if err := quick.Check(accepts, nil); err != nil {
		t.Error(err)
	}
}

func TestParseOperandRejectsEverythingElse(t *testing.T) {
	rejects := func(s notOperand) bool {
		_, ok := domain.ParseOperand(string(s))
		return !ok
	}
	if err := quick.Check(rejects, nil); err != nil {
		t.Error(err)
	}
}

// A fraction operand means exactly what it spells: the numerator over the
// denominator. Worth stating as a property because big.Rat's own parser disagrees —
// inside a fraction it honours base prefixes, reading "010/2" as 4 rather than 5.
type fractionSpelling struct{ numerator, denominator string }

func (fractionSpelling) Generate(r *rand.Rand, _ int) reflect.Value {
	var numerator, denominator strings.Builder
	if r.Intn(2) == 0 {
		numerator.WriteByte('-')
	}
	writeDigits(&numerator, r, 1+r.Intn(3))
	denominator.WriteByte(byte('1' + r.Intn(9)))
	writeDigits(&denominator, r, r.Intn(3))
	return reflect.ValueOf(fractionSpelling{numerator.String(), denominator.String()})
}

func TestAFractionMeansNumeratorOverDenominator(t *testing.T) {
	means := func(f fractionSpelling) bool {
		whole, ok := domain.ParseOperand(f.numerator + "/" + f.denominator)
		return ok && same(whole, apply(divide, number(f.numerator), number(f.denominator)))
	}
	if err := quick.Check(means, nil); err != nil {
		t.Error(err)
	}
}

func TestRenderingIsCanonical(t *testing.T) {
	canonical := func(o operand) bool {
		n, ok := domain.ParseOperand(string(o))
		respelt, respeltOK := domain.ParseOperand(respell(string(o)))
		return ok && respeltOK && n.String() == respelt.String()
	}
	if err := quick.Check(canonical, nil); err != nil {
		t.Error(err)
	}
}

func TestRenderingIsInLowestTerms(t *testing.T) {
	lowest := func(o operand) bool {
		n, ok := domain.ParseOperand(string(o))
		if !ok {
			return false
		}
		numerator, denominator, split := strings.Cut(n.String(), "/")
		if !split {
			return isInteger(numerator)
		}
		return coprime(numerator, denominator) && greaterThanOne(denominator)
	}
	if err := quick.Check(lowest, nil); err != nil {
		t.Error(err)
	}
}

func FuzzParseOperand(f *testing.F) {
	for _, seed := range []string{
		"0", "0.1", "-3.5", "1/3", "22/7", "010/2", "1/0", "1/02", "1/2/3", "1e5", "0x10", "", " 1", "1.", "٣",
	} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, s string) {
		n, ok := domain.ParseOperand(s)
		if !ok {
			return
		}
		numerator, denominator, split := strings.Cut(n.String(), "/")
		if !split {
			if !isInteger(numerator) {
				t.Fatalf("ParseOperand(%q) rendered %q, not an integer", s, n.String())
			}
			return
		}
		if !coprime(numerator, denominator) || !greaterThanOne(denominator) {
			t.Fatalf("ParseOperand(%q) rendered %q, not in lowest terms", s, n.String())
		}
	})
}

// respell writes the same value another way the grammar admits — a decimal gains
// leading and trailing zeros, a fraction is scaled — so that canonical rendering
// is tested against a spelling the parser has to normalise.
func respell(o string) string {
	sign, digits := "", o
	if strings.HasPrefix(o, "-") {
		sign, digits = "-", o[1:]
	}
	if numerator, denominator, isFraction := strings.Cut(digits, "/"); isFraction {
		return sign + numerator + "0/" + denominator + "0"
	}
	padded := "0" + digits
	if strings.Contains(padded, ".") {
		padded += "00"
	} else {
		padded += ".000"
	}
	return sign + padded
}

func isInteger(s string) bool {
	_, ok := new(big.Int).SetString(s, 10)
	return ok
}

func coprime(a, b string) bool {
	x, _ := new(big.Int).SetString(a, 10)
	y, _ := new(big.Int).SetString(b, 10)
	return new(big.Int).GCD(nil, nil, new(big.Int).Abs(x), y).Cmp(big.NewInt(1)) == 0
}

func greaterThanOne(s string) bool {
	n, _ := new(big.Int).SetString(s, 10)
	return n.Cmp(big.NewInt(1)) > 0
}
