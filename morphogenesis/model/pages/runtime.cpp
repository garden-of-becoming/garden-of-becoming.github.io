// WASM adapter. Particle identity, intervention time and checkpoints live
// outside the cell rule. A checkpoint always represents a post-edit frame.
#include "../transport.cpp"
#include <map>
static float cfg[24 + 26 + 28812], display[8200 * 7];
static unsigned char flags[8200];
static Tissue *g = nullptr;
static int step = 0, mode = 0;
static bool transmit = true;
struct Snapshot {
    vector<Cell> cells;
    vector<Extra> state;
    mt19937 rng;
    bool colors;
};
static map<int, Snapshot> past;
static void save() { past.insert_or_assign(step, Snapshot{g->cells, g->state, g->rng, transmit}); }
extern "C" float *coefficients() { return cfg; }
extern "C" int population() { return g->cells.size(); }
extern "C" const int *parents() { return g->parents.data(); }
extern "C" unsigned char *selection() { return flags; }
extern "C" int communicating() { return transmit; }
extern "C" float *particles() {
    for (int i = 0; i < population() && i < 8200; i++) {
        const auto &a = g->cells[i];
        const auto &z = g->state[i];
        float *r = display + 7 * i;
        r[0] = a.p.x;
        r[1] = a.p.y;
        for (int k = 0; k < 3; k++)
            r[k + 2] = a.h[k];
        // 24-bit reflectance packed exactly into a float32.
        int rgb = 0;
        for (float p : z.pigment)
            rgb = rgb * 256 + int(.5f + 255.f * clamp(1.f - p, 0.f, 1.f));
        r[5] = float(rgb);
        r[6] = z.pulse;
    }
    return display;
}
extern "C" void start(unsigned seed, int arm) {
    past.clear();
    delete g;
    g = new Tissue(seed, cfg, cfg + 50, cfg + 24);
    mode = arm;
    step = 0;
    transmit = true;
    save();
}
extern "C" int advance() {
    if (population() == 0 || population() > 8100)
        return 0;
    int events[4] = {};
    g->tick(events, mode != 3 && !(mode == 1 && step >= 48), !(mode == 2 && step >= 48), transmit,
            false);
    if (population() == 0 || population() > 8100)
        return 0;
    ++step;
    if (step % 20 == 0)
        save();
    return population();
}
extern "C" int edit(int at, int action, int color) {
    if (at < 0 || at > step)
        return -1;
    auto it = prev(past.upper_bound(at));
    const auto &s = it->second;
    g->cells = s.cells;
    g->state = s.state;
    g->rng = s.rng;
    transmit = s.colors;
    step = it->first;
    while (step < at)
        if (!advance())
            return -1;
    int kept = 0;
    for (int i = 0; i < population(); ++i) {
        if (flags[i] && action == 0)
            continue;
        if (flags[i] && action == 1)
            g->state[i].emit = g->state[i].pigment = Channels{};
        g->cells[kept] = g->cells[i];
        g->state[kept++] = g->state[i];
    }
    if (!kept)
        return -1;
    if (action == 2)
        transmit = bool(color);
    g->cells.resize(kept);
    g->state.resize(kept);
    past.erase(past.upper_bound(at), past.end());
    save();
    return kept;
}
