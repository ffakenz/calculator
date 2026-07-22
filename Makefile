BACKEND := backend

.PHONY: ci backend-build backend-fmt backend-vet backend-test backend-cover backend-run

ci: backend-build backend-fmt backend-vet backend-test

backend-build:
	cd $(BACKEND) && go build ./...

backend-fmt:
	@cd $(BACKEND) && unformatted=$$(gofmt -l .) && [ -z "$$unformatted" ] || { echo "gofmt needed: $$unformatted"; exit 1; }

backend-vet:
	cd $(BACKEND) && go vet ./...

# -count=1 is load-bearing: the contract tests read docs/api-spec.yml, which the
# test cache does not track, so a cached pass would hide spec drift.
backend-test:
	cd $(BACKEND) && go test -count=1 ./...

backend-cover:
	cd $(BACKEND) && go test -count=1 -coverpkg=./... -coverprofile=coverage.out ./... && go tool cover -func=coverage.out

backend-run:
	cd $(BACKEND) && go run ./cmd/calculator
