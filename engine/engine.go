package main

import (
	"context"
	"errors"
	"fmt"

	"github.com/nelhage/taktician/ai"
	"github.com/nelhage/taktician/ptn"
	"github.com/nelhage/taktician/tak"
)

const (
	MinSize = 3
	MaxSize = 8
)

type GameReq struct {
	Size  int      `json:"size"`
	Moves []string `json:"moves"`
}

type Reserve struct {
	Stones int `json:"stones"`
	Caps   int `json:"caps"`
}

type State struct {
	Size   int      `json:"size"`
	Moves  []string `json:"moves"`
	Ply    int      `json:"ply"`
	ToMove string   `json:"toMove"` // "white" | "black"
	// Board[y][x]: pilha de baixo para cima; y=0 é a fileira 1.
	Board   [][][]string       `json:"board"`
	Reserve map[string]Reserve `json:"reserve"`
	Flats   map[string]int     `json:"flats"`
	Over    bool               `json:"over"`
	Winner  string             `json:"winner,omitempty"` // "white" | "black" | "draw"
	Reason  string             `json:"reason,omitempty"` // "road" | "flats"
}

func colorName(c tak.Color) string {
	switch c {
	case tak.White:
		return "white"
	case tak.Black:
		return "black"
	}
	return "draw"
}

func replay(req GameReq) (*tak.Position, []string, error) {
	if req.Size < MinSize || req.Size > MaxSize {
		return nil, nil, fmt.Errorf("tamanho inválido: %d", req.Size)
	}
	p := tak.New(tak.Config{Size: req.Size})
	norm := make([]string, 0, len(req.Moves))
	for i, s := range req.Moves {
		next, m, err := applyMove(p, s)
		if err != nil {
			return nil, nil, fmt.Errorf("lance %d (%s): %w", i+1, s, err)
		}
		p = next
		norm = append(norm, ptn.FormatMove(m))
	}
	return p, norm, nil
}

func applyMove(p *tak.Position, s string) (*tak.Position, tak.Move, error) {
	if over, _ := p.GameOver(); over {
		return nil, tak.Move{}, errors.New("a partida já acabou")
	}
	m, err := ptn.ParseMove(s)
	if err != nil {
		return nil, m, err
	}
	if m.Type == tak.Pass {
		return nil, m, errors.New("passar a vez não é permitido")
	}
	next, err := p.Move(m)
	if err != nil {
		return nil, m, err
	}
	return next, m, nil
}

func stateOf(p *tak.Position, moves []string) State {
	size := p.Size()
	cfg := p.Config()
	st := State{
		Size:   size,
		Moves:  moves,
		Ply:    p.MoveNumber(),
		ToMove: colorName(p.ToMove()),
		Board:  make([][][]string, size),
		Flats:  map[string]int{},
	}
	capsOnBoard := map[tak.Color]int{}
	for y := 0; y < size; y++ {
		st.Board[y] = make([][]string, size)
		for x := 0; x < size; x++ {
			sq := p.At(x, y) // índice 0 = topo
			stack := make([]string, len(sq))
			for i, pc := range sq {
				stack[len(sq)-1-i] = pc.String()
				if pc.Kind() == tak.Capstone {
					capsOnBoard[pc.Color()]++
				}
			}
			st.Board[y][x] = stack
		}
	}
	st.Reserve = map[string]Reserve{
		"white": {Stones: p.WhiteStones(), Caps: cfg.Capstones - capsOnBoard[tak.White]},
		"black": {Stones: p.BlackStones(), Caps: cfg.Capstones - capsOnBoard[tak.Black]},
	}
	d := p.WinDetails()
	st.Flats["white"], st.Flats["black"] = d.WhiteFlats, d.BlackFlats
	if d.Over {
		st.Over = true
		st.Winner = colorName(d.Winner)
		if d.Reason == tak.RoadWin {
			st.Reason = "road"
		} else {
			st.Reason = "flats"
		}
	}
	return st
}

func GetState(req GameReq) (State, error) {
	p, norm, err := replay(req)
	if err != nil {
		return State{}, err
	}
	return stateOf(p, norm), nil
}

func Play(req GameReq, move string) (State, error) {
	p, norm, err := replay(req)
	if err != nil {
		return State{}, err
	}
	next, m, err := applyMove(p, move)
	if err != nil {
		return State{}, err
	}
	return stateOf(next, append(norm, ptn.FormatMove(m))), nil
}

type Level struct {
	Depth    int    `json:"depth"`
	MaxEvals uint64 `json:"maxEvals"`
	// Sorteia entre lances até Window pontos piores que o melhor (~400 = um flat).
	Window int64 `json:"window"`
}

// Valores iniciais; calibrar jogando um nível contra o outro.
var Levels = []Level{
	{Depth: 1, MaxEvals: 20_000, Window: 1200},
	{Depth: 1, MaxEvals: 20_000, Window: 500},
	{Depth: 2, MaxEvals: 50_000, Window: 500},
	{Depth: 2, MaxEvals: 50_000, Window: 250},
	{Depth: 3, MaxEvals: 100_000, Window: 400},
	{Depth: 3, MaxEvals: 100_000, Window: 120},
	{MaxEvals: 40_000, Window: 60},
	{MaxEvals: 100_000},
	{MaxEvals: 250_000},
	{Depth: 6, MaxEvals: 600_000},
}

type aiKey struct{ size, level int }

var players = map[aiKey]*ai.MinimaxAI{}

func player(size, level int) *ai.MinimaxAI {
	k := aiKey{size, level}
	if m, ok := players[k]; ok {
		return m
	}
	l := Levels[level-1]
	m := ai.NewMinimax(ai.MinimaxConfig{
		Size:            size,
		Depth:           l.Depth,
		MaxEvals:        l.MaxEvals,
		RandomizeWindow: l.Window,
		TableMem:        8 << 20,
	})
	players[k] = m
	return m
}

type BestMoveResult struct {
	Move  string `json:"move"`
	State State  `json:"state"`
}

func BestMove(req GameReq, level int, seed int64) (BestMoveResult, error) {
	if level < 1 || level > len(Levels) {
		return BestMoveResult{}, fmt.Errorf("nível inválido: %d", level)
	}
	p, norm, err := replay(req)
	if err != nil {
		return BestMoveResult{}, err
	}
	if over, _ := p.GameOver(); over {
		return BestMoveResult{}, errors.New("a partida já acabou")
	}
	m := player(req.Size, level)
	if seed == 0 {
		seed = 1
	}
	m.Cfg.Seed = seed
	mv := m.GetMove(context.Background(), p)
	next, err := p.Move(mv)
	if err != nil {
		return BestMoveResult{}, fmt.Errorf("engine devolveu lance inválido: %w", err)
	}
	s := ptn.FormatMove(mv)
	return BestMoveResult{Move: s, State: stateOf(next, append(norm, s))}, nil
}

// Do ponto de vista de quem joga. Win = ±1 em vitória/derrota forçada.
type Eval struct {
	Score int64    `json:"score"`
	Win   int      `json:"win"`
	Best  string   `json:"best,omitempty"`
	PV    []string `json:"pv,omitempty"`
	Depth int      `json:"depth"`
}

var analyzers = map[int]*ai.MinimaxAI{}

const scoreCap = 20_000

func Evaluate(req GameReq, maxEvals uint64) (Eval, error) {
	p, _, err := replay(req)
	if err != nil {
		return Eval{}, err
	}
	if d := p.WinDetails(); d.Over {
		e := Eval{}
		switch d.Winner {
		case p.ToMove():
			e.Score, e.Win = scoreCap, 1
		case tak.NoColor:
		default:
			e.Score, e.Win = -scoreCap, -1
		}
		return e, nil
	}
	m, ok := analyzers[req.Size]
	if !ok {
		m = ai.NewMinimax(ai.MinimaxConfig{Size: req.Size, TableMem: 32 << 20, Seed: 1})
		analyzers[req.Size] = m
	}
	if maxEvals == 0 {
		maxEvals = 200_000
	}
	m.Cfg.MaxEvals = maxEvals
	pv, v, st := m.Analyze(context.Background(), p)
	e := Eval{Score: v, Depth: st.Depth}
	switch {
	case v > ai.WinThreshold:
		e.Score, e.Win = scoreCap, 1
	case v < -ai.WinThreshold:
		e.Score, e.Win = -scoreCap, -1
	case v > scoreCap:
		e.Score = scoreCap
	case v < -scoreCap:
		e.Score = -scoreCap
	}
	for i, mv := range pv {
		s := ptn.FormatMove(mv)
		if i == 0 {
			e.Best = s
		}
		e.PV = append(e.PV, s)
	}
	return e, nil
}

type Info struct {
	Levels []Level        `json:"levels"`
	Sizes  map[int][2]int `json:"sizes"` // [peças, capstones]
}

func GetInfo() Info {
	info := Info{Levels: Levels, Sizes: map[int][2]int{}}
	for s := MinSize; s <= MaxSize; s++ {
		c := tak.New(tak.Config{Size: s}).Config()
		info.Sizes[s] = [2]int{c.Pieces, c.Capstones}
	}
	return info
}
