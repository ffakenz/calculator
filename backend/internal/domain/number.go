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
// comes first: big.Rat also reads fractions, exponents and hex, none of which
// the contract admits as an operand.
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
