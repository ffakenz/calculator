package domain

import (
	"math/big"
	"regexp"
)

// The operand grammar spells a number two ways (ADR 10): as the decimal a person
// types, and as the exact rational this service answers with, so that a result can
// be sent straight back as the next operand. A denominator cannot be spelled zero,
// which keeps "1/0" a value that was never a number rather than a division that
// has no answer.
//
// The language is the contract's, and a property holds it to OperandString's pattern
// read from docs/api-spec.yml at test runtime. What is captured is this side's own
// business, which is why the frontend's copy of this expression looks different: only
// a fraction's parts are pulled out here, because a decimal goes to SetString whole
// and it is the fraction form that SetString would misread.
var operandGrammar = regexp.MustCompile(`^(-?\d+)(?:\.\d+|/([1-9]\d*))?$`)

// Number is an exact rational. Its zero value is zero, and every other value
// comes from ParseOperand, so a Number's existence proves it is a number.
type Number struct {
	r big.Rat
}

// ParseOperand is the only way raw input becomes a Number, and it reads each
// spelling the way the grammar means it. The gate runs first either way, because
// big.Rat also reads exponents and hex, neither of which the contract admits — and
// it reads them eagerly, so "1e1000000" is nine bytes that buy a million-digit
// numerator. Matching first means an operand costs what its own length says it
// costs, which a fraction does too.
//
// A fraction is then built from two base-10 integers rather than handed to
// SetString, which inside a fraction honours base prefixes: it reads "010/2" as
// octal and answers 4 where the contract says 5 — a wrong answer, not a rejection.
// Outside a fraction there is no such rule, so a decimal goes to SetString whole.
// The parse cannot fail after the gate, but it is still asked: a total function
// does not assume, and the alternative is dereferencing the nil a failure returns.
func ParseOperand(s string) (Number, bool) {
	spelling := operandGrammar.FindStringSubmatch(s)
	if spelling == nil {
		return Number{}, false
	}
	if numerator, denominator := spelling[1], spelling[2]; denominator != "" {
		return ratio(numerator, denominator)
	}
	value, ok := new(big.Rat).SetString(s)
	if !ok {
		return Number{}, false
	}
	return Number{r: *value}, true
}

// ratio is reached only through the grammar, whose denominator opens on 1–9, so
// the zero divisor that would panic SetFrac is unspellable.
func ratio(numerator, denominator string) (Number, bool) {
	top, isTop := new(big.Int).SetString(numerator, 10)
	bottom, isBottom := new(big.Int).SetString(denominator, 10)
	if !isTop || !isBottom {
		return Number{}, false
	}
	return Number{r: *new(big.Rat).SetFrac(top, bottom)}, true
}

func (n Number) String() string {
	return n.r.RatString()
}

func (n Number) add(m Number) Number {
	return Number{r: *new(big.Rat).Add(&n.r, &m.r)}
}

func (n Number) sub(m Number) Number {
	return Number{r: *new(big.Rat).Sub(&n.r, &m.r)}
}

func (n Number) mul(m Number) Number {
	return Number{r: *new(big.Rat).Mul(&n.r, &m.r)}
}

func (n Number) div(m Number) (Number, bool) {
	if m.r.Sign() == 0 {
		return Number{}, false
	}
	return Number{r: *new(big.Rat).Quo(&n.r, &m.r)}, true
}
