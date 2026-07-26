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

// An answer is allowed to be about as large as a question, which the boundary already
// caps at 65536 bytes. Without a bound the exponent buys size for nothing: eleven
// bytes ask for 2^99999999999 and no amount of memory answers it. The bound is read
// off the operands before anything is multiplied, so an oversized power costs a
// comparison rather than the machine.
const maxResultBits = 1 << 18

// pow raises n to an exact rational exponent, or refuses (ADR 14). The root is taken
// before the power because (a^(1/q))^p and (a^p)^(1/q) agree on the answer but not on
// the size of the working: only this order keeps 9^(3/2) from building 729 first.
func (n Number) pow(exponent Number) (Number, Failure, bool) {
	root, failure, isRoot := n.nthRoot(exponent.r.Denom())
	if !isRoot {
		return Number{}, failure, false
	}
	return root.raise(exponent.r.Num())
}

// nthRoot answers n^(1/index) when that value is rational — the numerator and the
// denominator must each be a perfect index-th power — and refuses when it is not.
// A negative operand has a real root only under an odd index.
func (n Number) nthRoot(index *big.Int) (Number, Failure, bool) {
	if index.Cmp(big.NewInt(1)) == 0 {
		return n, Failure{}, true
	}
	numerator, denominator := n.r.Num(), n.r.Denom()
	isNegative := numerator.Sign() < 0
	if isNegative && index.Bit(0) == 0 {
		return Number{}, unrepresentableResult("an even root of a negative number is not a real number"), false
	}
	top, isTop := exactRoot(new(big.Int).Abs(numerator), index)
	bottom, isBottom := exactRoot(new(big.Int).Set(denominator), index)
	if !isTop || !isBottom {
		return Number{}, unrepresentableResult("no exact rational result"), false
	}
	if isNegative {
		top.Neg(top)
	}
	return Number{r: *new(big.Rat).SetFrac(top, bottom)}, Failure{}, true
}

// raise multiplies out a whole power, having first refused any that would not fit.
// A negative exponent inverts the fraction, so it is the operand being zero rather
// than the exponent that has no answer.
func (n Number) raise(exponent *big.Int) (Number, Failure, bool) {
	if exponent.Sign() == 0 {
		return Number{r: *new(big.Rat).SetInt64(1)}, Failure{}, true
	}
	numerator, denominator := n.r.Num(), n.r.Denom()
	if exponent.Sign() < 0 {
		if numerator.Sign() == 0 {
			return Number{}, divisionByZero(), false
		}
		numerator, denominator = denominator, numerator
	}
	magnitude := new(big.Int).Abs(exponent)
	if !fits(numerator, denominator, magnitude) {
		return Number{}, unrepresentableResult("result is too large to represent"), false
	}
	return Number{r: *new(big.Rat).SetFrac(
		new(big.Int).Exp(numerator, magnitude, nil),
		new(big.Int).Exp(denominator, magnitude, nil),
	)}, Failure{}, true
}

// A power multiplies bit length, so the answer's size is the operand's times the
// exponent. Two cases never grow and so are never refused: the first power, whose answer
// is the operand the boundary has already accepted — refusing it would make `power` less
// total than `multiply` over the very same operands — and zero and ±1, which are exactly
// the values whose two lengths sum to no more than two.
func fits(numerator, denominator, magnitude *big.Int) bool {
	if magnitude.Cmp(big.NewInt(1)) == 0 {
		return true
	}
	bits := int64(numerator.BitLen() + denominator.BitLen())
	if bits <= 2 {
		return true
	}
	// Divided rather than multiplied so a large operand cannot overflow the comparison;
	// the first power is already answered above, which is what the flooring would lose.
	return magnitude.IsInt64() && magnitude.Int64() <= maxResultBits/bits
}

// exactRoot is the whole index-th root of a non-negative x, when x has one. Newton
// descends from an over-estimate and settles on the floor of the true root; that
// floor is then multiplied back out to decide, so a rounded root is never mistaken
// for an exact one.
func exactRoot(x, index *big.Int) (*big.Int, bool) {
	if x.Sign() == 0 || x.Cmp(big.NewInt(1)) == 0 {
		return new(big.Int).Set(x), true
	}
	// x is at least 2 here, so a whole root needs 2^index <= x. Anything above that
	// has a root between 1 and 2, and the same bound is what keeps index countable.
	if !index.IsInt64() || index.Int64() >= int64(x.BitLen()) {
		return nil, false
	}
	degree, below := index, new(big.Int).Sub(index, big.NewInt(1))
	// x < 2^BitLen, so 2^ceil(BitLen/index) is above the root and the descent is safe.
	guess := new(big.Int).Lsh(big.NewInt(1), uint((int64(x.BitLen())+index.Int64()-1)/index.Int64()))
	for {
		next := new(big.Int).Exp(guess, below, nil)
		next.Quo(x, next)
		next.Add(next, new(big.Int).Mul(below, guess))
		next.Quo(next, degree)
		if next.Cmp(guess) >= 0 {
			break
		}
		guess = next
	}
	if new(big.Int).Exp(guess, degree, nil).Cmp(x) != 0 {
		return nil, false
	}
	return guess, true
}
