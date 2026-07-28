# Architecture Decision Records

Architecturally significant decisions for the calculator, recorded as short,
numbered Markdown files. See [ADR 1](0001-record-architecture-decisions.md) for
why we keep these.

## Convention

- One decision per file, named `NNNN-kebab-title.md`, numbered sequentially and
  without gaps. A number, once assigned, is never reused.
- Each record follows [`template.md`](template.md): Status, Motivation, Decision,
  Consequences.
- Status is one of `Draft`, `Accepted`, `Rejected`, or `Superseded by ADR M`.
- Decisions are superseded, not edited away: a reversed decision is kept with its
  status updated, and the superseding record names what it replaces.

## Index

- [1. Record Architecture Decisions](0001-record-architecture-decisions.md)
- [2. Single Operation as the Calculation Unit](0002-single-operation-as-the-calculation-unit.md)
- [3. Numbers as Exact Rationals](0003-numbers-as-exact-rationals.md)
- [4. Typed Failures with Stable Error Codes](0004-typed-failures-with-stable-error-codes.md)
- [5. Calculation over HTTP](0005-calculation-over-http.md)
- [6. Result Representation and Display Precision](0006-result-representation-and-display-precision.md)
- [7. OpenAPI as the Contract Source; Generated TypeScript Client](0007-openapi-as-the-contract-source.md)
- [8. Hexagonal Backend Architecture](0008-hexagonal-architecture.md)
- [9. Schema Validation in the Contract Tests](0009-schema-validation-in-the-contract-tests.md)
- [10. Every Result Is a Valid Operand](0010-every-result-is-a-valid-operand.md)
- [11. The Calculator Session as a Pure Key-Fold](0011-the-calculator-session-as-a-pure-key-fold.md)
- [12. Session History Beside the Session](0012-session-history-beside-the-session.md)
- [13. Calculator Modes as a Nested Alphabet](0013-calculator-modes-as-a-nested-alphabet.md)
- [14. Exponentiation in the Rational Domain](0014-exponentiation-in-the-rational-domain.md)
