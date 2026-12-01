package main

import (
	"bufio"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

// The answer the user wants to review is already on disk: Claude Code keeps
// every session as a JSON Lines transcript. Reading it from there saves the
// assistant from typing its own message out again into a file.

type transcriptRow struct {
	Type        string `json:"type"`
	IsMeta      bool   `json:"isMeta"`
	IsSidechain bool   `json:"isSidechain"`
	Message     struct {
		Content json.RawMessage `json:"content"`
	} `json:"message"`
}

type contentBlock struct {
	Type string `json:"type"`
	Text string `json:"text"`
}

// blocks reads a message content that is either a plain string or a list of blocks.
func blocks(raw json.RawMessage) []contentBlock {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return []contentBlock{{Type: "text", Text: s}}
	}
	var list []contentBlock
	_ = json.Unmarshal(raw, &list)
	return list
}

// lastAnswer returns the assistant's last text message that precedes the
// user's latest prompt: the answer the user was looking at when they asked
// for a review. Subagent traffic, tool results and the harness's own
// (meta) user records are not prompts.
func lastAnswer(r io.Reader) (string, error) {
	reader := bufio.NewReaderSize(r, 1<<20)
	var lastText, answer string
	seenPrompt := false
	for {
		line, err := reader.ReadBytes('\n')
		if len(line) > 0 {
			var row transcriptRow
			if json.Unmarshal(line, &row) == nil && !row.IsSidechain {
				switch row.Type {
				case "assistant":
					for _, b := range blocks(row.Message.Content) {
						if b.Type == "text" && strings.TrimSpace(b.Text) != "" {
							lastText = b.Text
						}
					}
				case "user":
					if row.IsMeta {
						break
					}
					for _, b := range blocks(row.Message.Content) {
						if b.Type == "text" && strings.TrimSpace(b.Text) != "" {
							answer, seenPrompt = lastText, true
							break
						}
					}
				}
			}
		}
		if err == io.EOF {
			break
		}
		if err != nil {
			return "", err
		}
	}
	if !seenPrompt || strings.TrimSpace(answer) == "" {
		return "", errors.New("no assistant message before the latest user prompt")
	}
	return answer, nil
}

// transcriptPath finds the transcript of the session this process runs in.
func transcriptPath() (string, error) {
	id := os.Getenv("CLAUDE_CODE_SESSION_ID")
	if id == "" || strings.ContainsAny(id, `/\*?[`) {
		return "", errors.New("CLAUDE_CODE_SESSION_ID is not set: not running inside a Claude Code session")
	}
	root := os.Getenv("CLAUDE_CONFIG_DIR")
	if root == "" {
		home, err := os.UserHomeDir()
		if err != nil {
			return "", err
		}
		root = filepath.Join(home, ".claude")
	}
	found, _ := filepath.Glob(filepath.Join(root, "projects", "*", id+".jsonl"))
	if len(found) != 1 {
		return "", fmt.Errorf("found %d transcripts for session %s under %s", len(found), id, root)
	}
	return found[0], nil
}

func lastAnswerOfSession() (string, error) {
	path, err := transcriptPath()
	if err != nil {
		return "", err
	}
	f, err := os.Open(path)
	if err != nil {
		return "", err
	}
	defer f.Close()
	return lastAnswer(f)
}
