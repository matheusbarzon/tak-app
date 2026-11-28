package main

import (
	"context"
	"fmt"
	"math/rand"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/nelhage/taktician/ai"
	"github.com/nelhage/taktician/tak"
)

// CALIBRATE=1 GAMES=20 SIZES=5,6 go test -run Calibrate -v -timeout 0
// Joga cada nível contra o seguinte, alternando cores e com abertura aleatória.
func TestCalibrate(t *testing.T) {
	if os.Getenv("CALIBRATE") == "" {
		t.Skip("defina CALIBRATE=1")
	}
	games := envInt("GAMES", 20)
	sizes := envInts("SIZES", []int{5, 6})
	from, to := envInt("FROM", 1), envInt("TO", len(Levels)-1)

	type job struct{ size, low, game int }
	type res struct {
		job
		high    float64
		elapsed [2]time.Duration
		moves   [2]int
	}
	jobs := make(chan job)
	results := make(chan res)
	var wg sync.WaitGroup
	for w := 0; w < envInt("WORKERS", 7); w++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for j := range jobs {
				r := res{job: j}
				highWhite := j.game%2 == 0
				r.high, r.elapsed, r.moves = playMatch(j.size, j.low, highWhite, int64(j.game*7919+j.low*31+j.size))
				results <- r
			}
		}()
	}
	go func() {
		for low := from; low <= to; low++ {
			for _, s := range sizes {
				for g := 0; g < games; g++ {
					jobs <- job{s, low, g}
				}
			}
		}
		close(jobs)
		wg.Wait()
		close(results)
	}()

	type key struct{ size, low int }
	score := map[key]float64{}
	count := map[key]int{}
	var tm [2]map[int]time.Duration
	var mv [2]map[int]int
	for i := range tm {
		tm[i], mv[i] = map[int]time.Duration{}, map[int]int{}
	}
	for r := range results {
		k := key{r.size, r.low}
		score[k] += r.high
		count[k]++
		for i, l := range []int{r.low, r.low + 1} {
			tm[i][l*10+r.size] += r.elapsed[i]
			mv[i][l*10+r.size] += r.moves[i]
		}
	}

	var b strings.Builder
	fmt.Fprintf(&b, "\n%-8s", "nível")
	for _, s := range sizes {
		fmt.Fprintf(&b, "  %dx%d (vitórias do mais forte)", s, s)
	}
	b.WriteString("\n")
	for low := from; low <= to; low++ {
		fmt.Fprintf(&b, "%2d vs %-2d", low+1, low)
		for _, s := range sizes {
			k := key{s, low}
			fmt.Fprintf(&b, "  %5.1f/%-3d = %3.0f%%                ", score[k], count[k], 100*score[k]/float64(count[k]))
		}
		b.WriteString("\n")
	}
	b.WriteString("\ntempo médio por lance (nativo; no celular ~5x):\n")
	for l := from; l <= to+1; l++ {
		fmt.Fprintf(&b, "nível %2d:", l)
		for _, s := range sizes {
			var d time.Duration
			var n int
			for i := range tm {
				d += tm[i][l*10+s]
				n += mv[i][l*10+s]
			}
			if n > 0 {
				fmt.Fprintf(&b, "  %dx%d %6s", s, s, (d / time.Duration(n)).Round(time.Millisecond))
			}
		}
		b.WriteString("\n")
	}
	t.Log(b.String())
}

// Devolve a pontuação do nível mais alto (1, 0.5 ou 0), tempo e lances de [baixo, alto].
func playMatch(size, low int, highWhite bool, seed int64) (float64, [2]time.Duration, [2]int) {
	rng := rand.New(rand.NewSource(seed))
	mk := func(level int) *ai.MinimaxAI {
		l := Levels[level-1]
		return ai.NewMinimax(ai.MinimaxConfig{
			Size: size, Depth: l.Depth, MaxEvals: l.MaxEvals,
			RandomizeWindow: l.Window, TableMem: 8 << 20, Seed: rng.Int63() + 1,
		})
	}
	bots := [2]*ai.MinimaxAI{mk(low), mk(low + 1)}
	var elapsed [2]time.Duration
	var moves [2]int

	p := tak.New(tak.Config{Size: size})
	for i := 0; i < 2; i++ {
		for {
			m := tak.Move{X: int8(rng.Intn(size)), Y: int8(rng.Intn(size)), Type: tak.PlaceFlat}
			if next, err := p.Move(m); err == nil {
				p = next
				break
			}
		}
	}
	for ply := 2; ply < 400; ply++ {
		if over, winner := p.GameOver(); over {
			switch {
			case winner == tak.NoColor:
				return 0.5, elapsed, moves
			case (winner == tak.White) == highWhite:
				return 1, elapsed, moves
			default:
				return 0, elapsed, moves
			}
		}
		idx := 0
		if (p.ToMove() == tak.White) == highWhite {
			idx = 1
		}
		start := time.Now()
		m := bots[idx].GetMove(context.Background(), p)
		elapsed[idx] += time.Since(start)
		moves[idx]++
		next, err := p.Move(m)
		if err != nil {
			panic(err)
		}
		p = next
	}
	return 0.5, elapsed, moves
}

func envInt(k string, def int) int {
	if v, err := strconv.Atoi(os.Getenv(k)); err == nil {
		return v
	}
	return def
}

func envInts(k string, def []int) []int {
	v := os.Getenv(k)
	if v == "" {
		return def
	}
	var out []int
	for _, s := range strings.Split(v, ",") {
		n, _ := strconv.Atoi(s)
		out = append(out, n)
	}
	return out
}
