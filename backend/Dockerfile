# syntax=docker/dockerfile:1

FROM golang:1.25 AS build

WORKDIR /src

COPY go.mod go.sum ./
RUN go mod download

COPY . .

# CGO_ENABLED=0 gives a static binary, so the runtime stage needs no libc.
# GOEXPERIMENT=jsonv2 is required: the boundary imports encoding/json/v2.
ENV CGO_ENABLED=0 GOEXPERIMENT=jsonv2
RUN go build -trimpath -ldflags="-s -w" -o /calculator ./cmd/calculator

FROM scratch

COPY --from=build /calculator /calculator

# 65534 is nobody. scratch has no /etc/passwd, so the id must be numeric.
USER 65534:65534

ENV PORT=8080
EXPOSE 8080

ENTRYPOINT ["/calculator"]
