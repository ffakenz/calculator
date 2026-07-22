package service

import "github.com/ffakenz/calculator/backend/internal/domain"

// Calculator is the inbound port: the use case "evaluate a calculation". The
// driving adapter depends on this interface, never the other way round.
type Calculator interface {
	Evaluate(calculation domain.Calculation) (domain.Number, domain.Failure, bool)
}

type calculator struct{}

func New() Calculator { return calculator{} }

func (calculator) Evaluate(calculation domain.Calculation) (domain.Number, domain.Failure, bool) {
	return domain.Evaluate(calculation)
}
