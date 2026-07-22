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

type decimal string

func (decimal) Generate(r *rand.Rand, _ int) reflect.Value {
	return reflect.ValueOf(decimal(generateDecimal(r)))
}

func generateDecimal(r *rand.Rand) string {
	var b strings.Builder
	if r.Intn(2) == 0 {
		b.WriteByte('-')
	}
	writeDigits(&b, r, 1+r.Intn(4))
	if r.Intn(2) == 0 {
		b.WriteByte('.')
		writeDigits(&b, r, 1+r.Intn(4))
	}
	return b.String()
}

func writeDigits(b *strings.Builder, r *rand.Rand, n int) {
	for i := 0; i < n; i++ {
		b.WriteByte(byte('0' + r.Intn(10)))
	}
}

type notDecimal string

var corruptions = []func(*rand.Rand, string) string{
	func(_ *rand.Rand, s string) string { return s + "/2" },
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

func (notDecimal) Generate(r *rand.Rand, _ int) reflect.Value {
	corrupt := corruptions[r.Intn(len(corruptions))]
	return reflect.ValueOf(notDecimal(corrupt(r, generateDecimal(r))))
}

func TestParseDecimalAcceptsTheOperandGrammar(t *testing.T) {
	accepts := func(d decimal) bool {
		_, ok := domain.ParseDecimal(string(d))
		return ok
	}
	if err := quick.Check(accepts, nil); err != nil {
		t.Error(err)
	}
}

func TestParseDecimalRejectsEverythingElse(t *testing.T) {
	rejects := func(s notDecimal) bool {
		_, ok := domain.ParseDecimal(string(s))
		return !ok
	}
	if err := quick.Check(rejects, nil); err != nil {
		t.Error(err)
	}
}

func TestRenderingIsCanonical(t *testing.T) {
	canonical := func(d decimal) bool {
		n, ok := domain.ParseDecimal(string(d))
		padded, paddedOK := domain.ParseDecimal(pad(string(d)))
		return ok && paddedOK && n.String() == padded.String()
	}
	if err := quick.Check(canonical, nil); err != nil {
		t.Error(err)
	}
}

func TestRenderingIsInLowestTerms(t *testing.T) {
	lowest := func(d decimal) bool {
		n, ok := domain.ParseDecimal(string(d))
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

func FuzzParseDecimal(f *testing.F) {
	for _, seed := range []string{"0", "0.1", "-3.5", "1/3", "1e5", "0x10", "", " 1", "1.", "٣"} {
		f.Add(seed)
	}
	f.Fuzz(func(t *testing.T, s string) {
		n, ok := domain.ParseDecimal(s)
		if !ok {
			return
		}
		numerator, denominator, split := strings.Cut(n.String(), "/")
		if !split {
			if !isInteger(numerator) {
				t.Fatalf("ParseDecimal(%q) rendered %q, not an integer", s, n.String())
			}
			return
		}
		if !coprime(numerator, denominator) || !greaterThanOne(denominator) {
			t.Fatalf("ParseDecimal(%q) rendered %q, not in lowest terms", s, n.String())
		}
	})
}

func pad(d string) string {
	digits := strings.TrimPrefix(d, "-")
	padded := "0" + digits
	if strings.Contains(padded, ".") {
		padded += "00"
	} else {
		padded += ".000"
	}
	if strings.HasPrefix(d, "-") {
		return "-" + padded
	}
	return padded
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
