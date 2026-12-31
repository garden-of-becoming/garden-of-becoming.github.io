// Narrow browser adapter. Parent slots are an observation of Model::step,
// not identifiers sensed by the population.
#include "../live.cpp"
#include <map>
static float coeff[1945];
static unsigned char erased[8500];
static Model *tissue = nullptr;
static int t = 0;
struct Snapshot {
    vector<Cell> body;
    mt19937 rng, dye, loss;
};
static map<int, Snapshot> snapshots;
static void store() {
    snapshots.insert_or_assign(t,
                               Snapshot{tissue->cells, tissue->rng, tissue->tint, tissue->death});
}
extern "C" float *coefficients() { return coeff; }
extern "C" int population() { return tissue->cells.size(); }
extern "C" const Cell *particles() { return tissue->cells.data(); }
extern "C" const int *parents() { return tissue->parents.data(); }
extern "C" unsigned char *selection() { return erased; }
extern "C" void start(unsigned seed) {
    snapshots.clear();
    delete tissue;
    tissue = new Model(coeff, coeff + 15, coeff + 24, -384, seed);
    t = 0;
    store();
}
extern "C" int advance() {
    int info[4] = {};
    tissue->step(0, info);
    int n = population();
    if (n == 0 || n > 8500)
        return 0;
    ++t;
    if (t % 24 == 0)
        store();
    return n;
}
extern "C" int excise(int at) {
    // Restore the latest checkpoint at or before the cursor, including
    // any earlier edits. Discard the future only after validating the cut.
    auto it = snapshots.upper_bound(at);
    if (it == snapshots.begin() || at < 0 || at > t)
        return -1;
    --it;
    auto &s = it->second;
    tissue->cells = s.body;
    tissue->rng = s.rng;
    tissue->tint = s.dye;
    tissue->death = s.loss;
    t = it->first;
    while (t < at)
        if (!advance())
            return -1;
    int n = population(), kept = 0;
    for (int i = 0; i < n; i++)
        if (!erased[i])
            ++kept;
    if (kept == 0 || kept == n)
        return -1;
    kept = 0;
    for (int i = 0; i < n; i++)
        if (!erased[i])
            tissue->cells[kept++] = tissue->cells[i];
    tissue->cells.resize(kept);
    snapshots.erase(snapshots.upper_bound(t), snapshots.end());
    store();
    return kept;
}
static_assert(sizeof(Cell) == 10 * sizeof(float));
