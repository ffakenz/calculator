BACKEND := backend
FRONTEND := frontend

# encoding/json/v2 is behind a build experiment: the boundary decodes with it,
# so every go invocation here needs the flag or the build fails to compile.
# Direct `go build`/`go test` outside these targets needs it too.
export GOEXPERIMENT := jsonv2

IMAGE := calculator-backend
FRONTEND_IMAGE := calculator-frontend
COMPOSE ?= docker compose
PORT ?= 8080

.PHONY: ci backend-build backend-fmt backend-vet backend-deps backend-test backend-cover \
        backend-run backend-image backend-image-run \
        frontend-install frontend-client frontend-check frontend-deps frontend-test \
        frontend-cover frontend-integration frontend-build frontend-dev frontend-image \
        up down logs

ci: backend-build backend-fmt backend-vet backend-deps backend-test \
    frontend-client frontend-check frontend-deps frontend-test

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

# Installing is a file target rather than a command: a fresh clone installs once,
# and every later run is a no-op until the lockfile moves.
frontend-install: $(FRONTEND)/node_modules

$(FRONTEND)/node_modules: $(FRONTEND)/package-lock.json
	cd $(FRONTEND) && npm ci
	@touch $@

# ADR 7: the client is generated from the contract and never hand-edited, so
# regenerating it must change nothing. If it does, the checked-in artifact has
# drifted from docs/api-spec.yml, and that fails the build rather than review.
frontend-client: $(FRONTEND)/node_modules
	@cd $(FRONTEND) && npm run --silent generate:api >/dev/null
	@[ -z "$$(git status --porcelain -- $(FRONTEND)/src/api/schema.d.ts)" ] || \
		{ echo "the generated API client does not match the contract: commit $(FRONTEND)/src/api/schema.d.ts"; exit 1; }

frontend-check: $(FRONTEND)/node_modules
	cd $(FRONTEND) && npm run lint

# fast-check and the testing libraries are tools for proving things and nothing more,
# so nothing that ships may reach them — the frontend's answer to backend-deps. There
# are two ways in and both are closed here: a production module importing one directly,
# or importing the test support that does. Grepping the built bundle would not do it:
# minification erases the package names it would look for.
frontend-deps: $(FRONTEND)/node_modules
	@cd $(FRONTEND) && strays=$$(grep -rlE "from '(fast-check|vitest|@testing-library/)" src --include='*.ts' --include='*.tsx' | grep -v '\.test\.' || true); \
		[ -z "$$strays" ] || { echo "production code reaches a test-only package:"; echo "$$strays"; exit 1; }
	@cd $(FRONTEND) && strays=$$(grep -rlE "from '\.\./*[^']*(test|integration)/" src --include='*.ts' --include='*.tsx' | grep -v '\.test\.' || true); \
		[ -z "$$strays" ] || { echo "production code imports test support:"; echo "$$strays"; exit 1; }

frontend-test: $(FRONTEND)/node_modules
	cd $(FRONTEND) && npm test

frontend-cover: $(FRONTEND)/node_modules
	cd $(FRONTEND) && npm run coverage

# The frontend's contract tests, held to the running service rather than to a reading of
# the document. Deliberately outside `ci`: the commit gate stays fast and needs
# no docker, and the workflow runs this as a step of its own.
#
# The service is a static binary on scratch, with no shell to run a healthcheck, so
# readiness is polled from here. The trap is what guarantees teardown when the suite
# fails, and curl is checked on its own status — nothing pipes in front of it.
frontend-integration: $(FRONTEND)/node_modules
	@trap '$(COMPOSE) down' EXIT; \
	 $(COMPOSE) up -d --build; \
	 for attempt in $$(seq 1 60); do \
	   curl -fs -o /dev/null -X POST http://localhost:$(PORT)/api/v1/calculations \
	     -H 'Content-Type: application/json' \
	     -d '{"kind":"binary","operator":"add","left":"1","right":"1"}' && break; \
	   [ $$attempt -lt 60 ] || { echo "the stack did not answer on port $(PORT)"; exit 1; }; \
	   sleep 1; \
	 done; \
	 cd $(FRONTEND) && CALCULATOR_BASE_URL=http://localhost:$(PORT)/api/v1 npm run --silent test:integration

frontend-build: $(FRONTEND)/node_modules
	cd $(FRONTEND) && npm run build

frontend-dev: $(FRONTEND)/node_modules
	cd $(FRONTEND) && npm run dev

frontend-image:
	cd $(FRONTEND) && docker build -t $(FRONTEND_IMAGE):latest .

# The full stack behind one port: the frontend serves the app and proxies the
# contract's /api prefix to the service, which is not published at all.
up:
	$(COMPOSE) up --build

down:
	$(COMPOSE) down

logs:
	$(COMPOSE) logs -f
