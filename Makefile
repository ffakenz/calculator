BACKEND := backend

# encoding/json/v2 is behind a build experiment: the boundary decodes with it,
# so every go invocation here needs the flag or the build fails to compile.
# Direct `go build`/`go test` outside these targets needs it too.
export GOEXPERIMENT := jsonv2

IMAGE := calculator-backend
PORT ?= 8080

.PHONY: ci backend-build backend-fmt backend-vet backend-deps backend-test backend-cover \
        backend-run backend-image backend-image-run

ci: backend-build backend-fmt backend-vet backend-deps backend-test

backend-build:
	cd $(BACKEND) && go build ./...

backend-fmt:
	@cd $(BACKEND) && unformatted=$$(gofmt -l .) && [ -z "$$unformatted" ] || { echo "gofmt needed: $$unformatted"; exit 1; }

backend-vet:
	cd $(BACKEND) && go vet ./...

# ADR 9 admits kin-openapi as a test-only dependency, on the condition that
# nothing it ships links against. This is that condition, checked: an import
# path whose first element carries a dot is somebody's domain, and the only one
# allowed in the served binary is this module's own.
backend-deps:
	@cd $(BACKEND) && strays=$$(go list -deps ./cmd/calculator | grep -E '^[^/]*\.' | grep -v '^github.com/ffakenz/calculator/backend' || true); \
	[ -z "$$strays" ] || { echo "the served binary links a non-standard-library dependency:"; echo "$$strays"; exit 1; }

# -count=1 is load-bearing: the contract tests read docs/api-spec.yml, which the
# test cache does not track, so a cached pass would hide spec drift.
backend-test:
	cd $(BACKEND) && go test -count=1 ./...

backend-cover:
	cd $(BACKEND) && go test -count=1 -coverpkg=./... -coverprofile=coverage.out ./... && go tool cover -func=coverage.out

backend-run:
	cd $(BACKEND) && go run ./cmd/calculator

backend-image:
	cd $(BACKEND) && docker build -t $(IMAGE):latest .

backend-image-run: backend-image
	docker run --rm -p $(PORT):8080 $(IMAGE):latest
