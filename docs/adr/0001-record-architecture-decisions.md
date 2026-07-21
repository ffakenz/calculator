# 1. Record Architecture Decisions

## Status

Accepted

## Motivation

This is a greenfield project whose shape will be set by a sequence of design
decisions — the calculation model, number semantics, error handling, the API
surface. Left in chat logs and commit messages, the reasoning behind each choice
is lost, and later work reopens settled questions without the context that closed
them.

## Decision

- Record each architecturally significant decision as an Architecture Decision
  Record: a short, numbered Markdown file under `docs/adr/`, following
  `template.md`.
- Number files sequentially and without gaps (`NNNN-kebab-title.md`); a number,
  once assigned, is never reused.
- Supersede rather than edit — a reversed decision is kept, marked `Superseded by
  ADR M`, and the new record names what it replaces.
- List every record in `README.md`.

## Consequences

- The reasoning behind the design is legible and outlives the people who wrote it.
- Reopening a settled question means reading one file, not reconstructing a debate.
- Each significant decision carries a small, deliberate writing cost — the point,
  not a side effect.
