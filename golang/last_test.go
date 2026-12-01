package main

import (
	"strings"
	"testing"
)

const transcript = `{"type":"user","message":{"content":"first question"}}
{"type":"assistant","message":{"content":[{"type":"thinking","thinking":"hm"}]}}
{"type":"assistant","message":{"content":[{"type":"text","text":"Looking."}]}}
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash"}]}}
{"type":"user","message":{"content":[{"type":"tool_result","content":"ok"}]}}
{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"subagent chatter"}]}}
{"type":"assistant","message":{"content":[{"type":"text","text":"The final answer.\nSecond line."}]}}
{"type":"system","content":"noise"}
not json at all
{"type":"user","message":{"content":"<command-name>/text-review</command-name>"}}
{"type":"user","isMeta":true,"message":{"content":[{"type":"text","text":"Base directory for this skill"}]}}
{"type":"assistant","message":{"content":[{"type":"text","text":"Opening the review."}]}}
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Bash"}]}}
`

func TestLastAnswerIsTheOneBeforeTheLatestPrompt(t *testing.T) {
	got, err := lastAnswer(strings.NewReader(transcript))
	if err != nil {
		t.Fatal(err)
	}
	if got != "The final answer.\nSecond line." {
		t.Fatalf("got %q", got)
	}
}

func TestLastAnswerNeedsAnAnswer(t *testing.T) {
	for name, text := range map[string]string{
		"empty":             "",
		"prompt only":       `{"type":"user","message":{"content":"hi"}}`,
		"answer, no prompt": `{"type":"assistant","message":{"content":[{"type":"text","text":"hello"}]}}`,
		"only tool results": `{"type":"assistant","message":{"content":[{"type":"text","text":"a"}]}}` + "\n" + `{"type":"user","message":{"content":[{"type":"tool_result","content":"x"}]}}`,
	} {
		if got, err := lastAnswer(strings.NewReader(text)); err == nil {
			t.Errorf("%s: expected an error, got %q", name, got)
		}
	}
}

func TestLastAnswerReadsVeryLongLines(t *testing.T) {
	long := strings.Repeat("x", 3<<20)
	text := `{"type":"assistant","message":{"content":[{"type":"text","text":"` + long + `"}]}}` + "\n" + `{"type":"user","message":{"content":"review"}}`
	got, err := lastAnswer(strings.NewReader(text))
	if err != nil || len(got) != len(long) {
		t.Fatalf("len %d, err %v", len(got), err)
	}
}
