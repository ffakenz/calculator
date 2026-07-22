package main

import (
	"log"
	"net/http"
	"os"
	"time"

	"github.com/ffakenz/calculator/backend/internal/handling"
	"github.com/ffakenz/calculator/backend/internal/service"
)

func main() {
	server := &http.Server{
		Addr:              ":" + port(),
		Handler:           handling.NewHandler(service.New()),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
	}
	log.Fatal(server.ListenAndServe())
}

func port() string {
	if configured := os.Getenv("PORT"); configured != "" {
		return configured
	}
	return "8080"
}
