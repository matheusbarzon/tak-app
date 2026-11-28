package main

import (
	"testing"
	"time"
)

func TestPieceTable(t *testing.T) {
	want := map[int][2]int{3: {10, 0}, 4: {15, 0}, 5: {21, 1}, 6: {30, 1}, 7: {40, 2}, 8: {50, 2}}
	got := GetInfo().Sizes
	for s, w := range want {
		if got[s] != w {
			t.Errorf("%dx%d: got %v want %v", s, s, got[s], w)
		}
	}
}

func TestOpeningPlacesOpponentPiece(t *testing.T) {
	st, err := Play(GameReq{Size: 5}, "a1")
	if err != nil {
		t.Fatal(err)
	}
	if got := st.Board[0][0]; len(got) != 1 || got[0] != "B" {
		t.Fatalf("a1 = %v, want [B]", got)
	}
	if _, err := Play(GameReq{Size: 5}, "Sa1"); err == nil {
		t.Fatal("wall on first move should be illegal")
	}
}

func TestRejectsIllegal(t *testing.T) {
	if _, err := Play(GameReq{Size: 5, Moves: []string{"a1", "e5"}}, "a1"); err == nil {
		t.Fatal("placing on occupied square should fail")
	}
	if _, err := Play(GameReq{Size: 2}, "a1"); err == nil {
		t.Fatal("size 2 should fail")
	}
}

func TestBotGamesAllSizes(t *testing.T) {
	for size := MinSize; size <= MaxSize; size++ {
		req := GameReq{Size: size}
		for ply := 0; ply < 400; ply++ {
			level := 1 + ply%2*4
			r, err := BestMove(req, level, int64(ply+1))
			if err != nil {
				t.Fatalf("%dx%d ply %d: %v", size, size, ply, err)
			}
			req.Moves = r.State.Moves
			if r.State.Over {
				t.Logf("%dx%d: %s by %s after %d plies", size, size, r.State.Winner, r.State.Reason, len(req.Moves))
				break
			}
		}
		if _, err := Evaluate(req, 20_000); err != nil {
			t.Fatal(err)
		}
	}
}

func TestLevelSpeed(t *testing.T) {
	if testing.Short() {
		t.Skip()
	}
	req := GameReq{Size: 6, Moves: []string{"a1", "f6", "c3", "d4", "c4", "d3"}}
	for l := 1; l <= len(Levels); l++ {
		start := time.Now()
		r, err := BestMove(req, l, 7)
		if err != nil {
			t.Fatal(err)
		}
		t.Logf("level %2d: %-6s %v", l, r.Move, time.Since(start).Round(time.Millisecond))
	}
}
