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
	}
	log.Fatal(server.ListenAndServe())
}

func port() string {
	if configured, set := os.LookupEnv("PORT"); set {
		return configured
	}
	return "8080"
}
