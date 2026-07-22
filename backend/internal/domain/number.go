package domain

import (
	"math/big"
	"regexp"
)

var decimalGrammar = regexp.MustCompile(`^-?\d+(\.\d+)?$`)

// Number is an exact rational. Its zero value is zero, and every other value
// comes from ParseDecimal, so a Number's existence proves it is a number.
type Number struct {
	r big.Rat
}

// ParseDecimal is the only way raw input becomes a Number. The grammar gate
// comes first, and the order is load-bearing twice over: big.Rat also reads
// fractions, exponents and hex, none of which the contract admits as an
// operand — and it reads them eagerly, so "1e1000000" is nine bytes that buy a
// million-digit numerator. Matching first means an operand costs what its own
// length says it costs. The parse cannot then fail, but it is still asked: a
// total function does not assume, and the alternative is dereferencing the nil
// big.Rat that a failure would return.
func ParseDecimal(s string) (Number, bool) {
	if !decimalGrammar.MatchString(s) {
		return Number{}, false
	}
	value, ok := new(big.Rat).SetString(s)
	if !ok {
		return Number{}, false
	}
	return Number{r: *value}, true
}

func (n Number) String() string {
	return n.r.RatString()
}

func (n Number) add(m Number) Number {
	var sum big.Rat
	return Number{r: *sum.Add(&n.r, &m.r)}
}

func (n Number) sub(m Number) Number {
	var difference big.Rat
	return Number{r: *difference.Sub(&n.r, &m.r)}
}

func (n Number) mul(m Number) Number {
	var product big.Rat
	return Number{r: *product.Mul(&n.r, &m.r)}
}

func (n Number) div(m Number) (Number, bool) {
	if m.r.Sign() == 0 {
		return Number{}, false
	}
	var quotient big.Rat
	return Number{r: *quotient.Quo(&n.r, &m.r)}, true
}
