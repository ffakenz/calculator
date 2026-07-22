package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ffakenz/calculator/backend/internal/handling"
	"github.com/ffakenz/calculator/backend/internal/service"
)

const shutdownGrace = 10 * time.Second

func main() {
	stopping, stopListening := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stopListening()

	server := &http.Server{
		Addr:              ":" + env("PORT", "8080"),
		Handler:           handling.NewHandler(service.New(), env("ALLOWED_ORIGIN", "http://localhost:5173")),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	drained := make(chan struct{})
	go func() {
		defer close(drained)
		<-stopping.Done()
		// The container stops this process with SIGTERM, and as pid 1 nothing
		// else would let the calculations already in flight finish answering.
		deadline, reached := context.WithTimeout(context.Background(), shutdownGrace)
		defer reached()
		if err := server.Shutdown(deadline); err != nil {
			log.Print(err)
		}
	}()

	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
	<-drained
}

func env(name, fallback string) string {
	if configured := os.Getenv(name); configured != "" {
		return configured
	}
	return fallback
}
