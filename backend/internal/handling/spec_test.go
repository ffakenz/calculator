package handling_test

import (
	"os"
	"strings"
	"testing"
)

const specPath = "../../../docs/api-spec.yml"

// contract is docs/api-spec.yml, read as the oracle for every assertion in
// contract_test.go. It indexes the subset of YAML the spec uses — nested
// mappings, flow sequences and flow mappings — by dotted path, so a rename or a
// moved key surfaces as a failing test rather than silent drift.
var contract = mustReadSpec()

type spec struct {
	scalars map[string]string
	paths   []string
}

func mustReadSpec() spec {
	source, err := os.ReadFile(specPath)
	if err != nil {
		panic("cannot read " + specPath + ": " + err.Error())
	}
	return parseSpec(string(source))
}

func parseSpec(source string) spec {
	type frame struct {
		indent int
		key    string
	}
	indexed := spec{scalars: map[string]string{}}
	var stack []frame
	blockIndent := -1
	for _, line := range strings.Split(source, "\n") {
		trimmed := strings.TrimLeft(line, " ")
		indent := len(line) - len(trimmed)
		if blockIndent >= 0 {
			if trimmed == "" || indent > blockIndent {
				continue
			}
			blockIndent = -1
		}
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		if item, isItem := strings.CutPrefix(trimmed, "- "); isItem {
			trimmed, indent = item, indent+2
		}
		key, value, isMapping := strings.Cut(trimmed, ":")
		if !isMapping {
			continue
		}
		for len(stack) > 0 && stack[len(stack)-1].indent >= indent {
			stack = stack[:len(stack)-1]
		}
		stack = append(stack, frame{indent: indent, key: strings.Trim(key, `'"`)})

		path := stack[0].key
		for _, above := range stack[1:] {
			path += "." + above.key
		}
		indexed.paths = append(indexed.paths, path)

		switch value = strings.TrimSpace(value); value {
		case "":
		case "|", ">":
			blockIndent = indent
		default:
			indexed.scalars[path] = strings.Trim(value, `'`)
		}
	}
	return indexed
}

func (s spec) scalar(t *testing.T, path string) string {
	t.Helper()
	value, found := s.scalars[path]
	if !found {
		t.Fatalf("%s: no scalar at %s", specPath, path)
	}
	return value
}

// list reads a flow sequence such as `enum: [add, subtract]`.
func (s spec) list(t *testing.T, path string) []string {
	t.Helper()
	raw := s.scalar(t, path)
	inner, isSequence := strings.CutPrefix(raw, "[")
	if !isSequence || !strings.HasSuffix(inner, "]") {
		t.Fatalf("%s: %s is not a flow sequence: %s", specPath, path, raw)
	}
	items := strings.Split(strings.TrimSuffix(inner, "]"), ",")
	for i, item := range items {
		items[i] = strings.Trim(strings.TrimSpace(item), `"`)
	}
	return items
}

func (s spec) children(t *testing.T, prefix string) []string {
	t.Helper()
	var direct []string
	for _, path := range s.paths {
		rest, below := strings.CutPrefix(path, prefix+".")
		if below && !strings.Contains(rest, ".") {
			direct = append(direct, rest)
		}
	}
	if len(direct) == 0 {
		t.Fatalf("%s: nothing under %s", specPath, prefix)
	}
	return direct
}

// object reads a mapping written either inline (`value: { ok: true }`) or as
// indented children, which is how the spec writes its longer examples.
func (s spec) object(t *testing.T, path string) map[string]any {
	t.Helper()
	if raw, inline := s.scalars[path]; inline {
		mapping, isMapping := parseFlow(raw).(map[string]any)
		if !isMapping {
			t.Fatalf("%s: %s is not a mapping: %s", specPath, path, raw)
		}
		return mapping
	}
	mapping := map[string]any{}
	for _, key := range s.children(t, path) {
		child := path + "." + key
		if raw, isScalar := s.scalars[child]; isScalar {
			mapping[key] = parseFlow(raw)
			continue
		}
		mapping[key] = s.object(t, child)
	}
	return mapping
}

type flowReader struct {
	input string
	at    int
}

func parseFlow(raw string) any {
	reader := &flowReader{input: raw}
	return reader.value()
}

func (r *flowReader) value() any {
	r.skipSpaces()
	if r.at >= len(r.input) {
		return ""
	}
	switch r.input[r.at] {
	case '{':
		return r.mapping()
	case '"':
		return r.quoted()
	}
	return r.bare()
}

func (r *flowReader) mapping() any {
	r.at++
	mapping := map[string]any{}
	for r.at < len(r.input) {
		r.skipSpaces()
		if r.at < len(r.input) && r.input[r.at] == '}' {
			r.at++
			break
		}
		key := r.until(':')
		r.at++
		mapping[strings.TrimSpace(key)] = r.value()
		r.skipSpaces()
		if r.at < len(r.input) && r.input[r.at] == ',' {
			r.at++
		}
	}
	return mapping
}

func (r *flowReader) quoted() any {
	r.at++
	quoted := r.until('"')
	r.at++
	return quoted
}

func (r *flowReader) bare() any {
	start := r.at
	for r.at < len(r.input) && r.input[r.at] != ',' && r.input[r.at] != '}' {
		r.at++
	}
	switch bare := strings.TrimSpace(r.input[start:r.at]); bare {
	case "true":
		return true
	case "false":
		return false
	default:
		return bare
	}
}

func (r *flowReader) until(delimiter byte) string {
	start := r.at
	for r.at < len(r.input) && r.input[r.at] != delimiter {
		r.at++
	}
	return r.input[start:r.at]
}

func (r *flowReader) skipSpaces() {
	for r.at < len(r.input) && r.input[r.at] == ' ' {
		r.at++
	}
}
