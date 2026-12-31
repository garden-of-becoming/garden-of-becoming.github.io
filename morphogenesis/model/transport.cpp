// Only contact perception, mechanical interaction and signal dynamics are inherited.
// No V2 growth table or V1 motion field is loaded.
#include "live.cpp"
using Outputs = array<float, 9>;
struct Law {
    const float *w;
    Bins bins;
    explicit Law(const float *weights) : w(weights) {
        bins.reset(w[1], int(w[0]));
        for (int i = 0; i < int(w[0]); ++i) {
            const auto c = w + 12 + 12 * i;
            bins.add({c[0], c[1]});
        }
    }
    Outputs read(const Channels &h) const {
        Channels z{};
        Outputs y{};
        for (int j = 0; j < 3; ++j)
            for (int k = 0; k < 3; ++k)
                z[j] += h[k] * w[3 + 3 * k + j];
        float norm = 1.e-8f, inv = 1 / (w[1] * w[1]);
        bins.each({z[0], z[1]}, [&](int i) {
            const float *r = w + 12 + 12 * i;
            float a = z[0] - r[0], b = z[1] - r[1], c = z[2] - r[2];
            float u = 1 - (a * a + b * b + c * c) * inv;
            if (u <= 0)
                return;
            float v = u * u * u * u * u;
            norm += v;
            for (int j = 0; j < 9; j++)
                y[j] += v * r[j + 3];
        });
        for (float &v : y)
            v /= norm;
        return y;
    }
};
struct Extra {
    Vec polarity;
    float pulse = 0;
    Channels emit{}, pigment{};
};
struct Nearby {
    Vec imbalance, alignment, colorBias;
    Channels sum{};
    float mass = 0, flux = 0;
};
struct Tuning {
    float b0, bn, bw, br, d0, dn, dw, dr, space, near, far, memory, align, speed, gradient,
        secretion, turnover, dye, brake, base, pulse, decay, traction, shear, adhesion, coupling;
};
struct Tissue : Model {
    Law law;
    Tuning p;
    vector<Extra> state{Extra{}}, future;
    vector<Nearby> fields;
    vector<Vec> active;
    vector<float> birth, loss;
    Tissue(unsigned seed, const float *settings, const float *weights, const float *options)
        : Model(settings, settings + 15, nullptr, 0, seed), law(weights) {
        static_assert(sizeof(Tuning) == 26 * sizeof(float));
        memcpy(&p, options, sizeof(p));
        s.adhesion = p.adhesion;
        parents = {-1};
    }
    void tick(int *stat, bool locomote, bool proliferate, bool communicate, bool scramble,
              const int *quota = nullptr, bool uniform = false) {
        observe();
        react(true, true);
        int n = cells.size();
        fields.assign(n, {});
        active.resize(n);
        birth.resize(n);
        loss.resize(n);
        float inv = 1 / (law.w[2] * law.w[2]);
        for (const auto &e : links) {
            auto &a = fields[e.a], &b = fields[e.b];
            auto &u = state[e.a], &v = state[e.b];
            Vec d = cells[e.b].p - cells[e.a].p;
            Vec dir = d * (e.weight / s.radius);
            a.imbalance += dir;
            b.imbalance -= dir;
            Vec delta = (v.polarity - u.polarity) * e.weight;
            a.alignment += delta;
            b.alignment -= delta;
            float dp = e.weight * (v.pulse - u.pulse);
            a.flux += dp;
            b.flux -= dp;
            Vec signal = dir * (v.pigment[1] - u.pigment[1]);
            a.colorBias += signal;
            b.colorBias += signal;
            float q = 1 - d.sq() * inv;
            if (q <= 0)
                continue;
            q *= q;
            a.mass += q;
            b.mass += q;
            for (int k = 0; k < 3; ++k) {
                a.sum[k] += q * v.emit[k];
                b.sum[k] += q * u.emit[k];
            }
        }
        hash.reset(s.spacing, 2 * n);
        for (int i = 0; i < n; ++i) {
            auto &a = cells[i];
            auto &z = state[i];
            auto &v = fields[i];
            auto r = law.read(a.h);
            for (int k = 0; k < 3; k++) {
                z.emit[k] += p.secretion * (r[k + 6] - z.emit[k]);
                float msg = communicate ? v.sum[k] / max(v.mass, 1.e-6f) : 0;
                float &c = z.pigment[k];
                float synthesis = 1.f / (1.f + expf(-3.6f * msg - 1.65f * (c - .5f)));
                c += p.turnover * (synthesis - c);
            }
            float density = sense[i].density * .25f;
            float f = r[0], g = r[3];
            // Rate and displacement heads share the same local basis.
            birth[i] = expf(clamp(
                p.b0 + p.bn * f + p.bw * g + p.br * density + p.dye * z.pigment[1], -18.f, 18.f));
            loss[i] = expf(clamp(p.d0 + p.dn * f + p.dw * g + p.dr * density, -18.f, 18.f));
            Vec flow = Vec{r[1], r[2]} * p.near + Vec{r[4], r[5]} * p.far +
                       v.imbalance * (p.space + p.coupling * (1 - f)) + v.colorBias * p.gradient;
            Vec vel = (z.polarity + v.alignment * p.align) * p.memory + flow * (1.f - p.memory);
            z.polarity = vel * (1.f / max(1.f, sqrtf(vel.sq())));
            z.pulse = p.decay * (z.pulse + .61f * v.flux);
            float gain = p.base + p.pulse * (z.pulse / (.22f + z.pulse));
            active[i] =
                z.polarity * (locomote ? p.speed * gain / (1 + p.brake * density * density) : 0.f);
            if (p.traction > 0)
                active[i] = active[i] * min(1.f, v.mass / p.traction);
        }
        if (p.shear != 0) {
            for (auto &e : links) {
                Vec transfer = (active[e.a] + active[e.b]) * (.5f * p.shear * e.weight);
                sense[e.a].force -= transfer;
                sense[e.b].force -= transfer;
            }
        }
        for (int i = 0; i < n; i++) {
            cells[i].p += active[i];
            cells[i].p += sense[i].force;
            hash.add(cells[i].p);
        }
        if (scramble)
            shuffle(birth.begin(), birth.end(), intervention);
        parents.clear();
        next.clear();
        future.clear();
        children.clear();
        auto emit = [&](Cell a, int i) {
            next.push_back(a);
            future.push_back(state[i]);
            parents.push_back(i);
        };
        auto propose = [&](int i, Cell &a, Cell &b) {
            for (int k = 0; k < 4; ++k) {
                float theta = 6.2831853f * uni(rng);
                Vec shift =
                    Vec{cosf(theta), sinf(theta)} * (s.spacing * (1.01f + s.spread * uni(rng)));
                Vec y = a.p + shift;
                bool ok = true;
                hash.each(y, [&](int j) {
                    Vec q = j < n ? cells[j].p : children[j - n];
                    if ((q - y).sq() < .8f * s.spacing * s.spacing)
                        ok = false;
                });
                if (!ok)
                    continue;
                b = a;
                b.p = y;
                a.p -= shift * .12f;
                hash.add(y);
                children.push_back(y);
                state[i].pulse += 1.f;
                return true;
            }
            return false;
        };
        if (!quota) {
            for (int i = 0; i < n; i++) {
                float u = uni(rng) * (1.f + birth[i] + loss[i]);
                if (u < loss[i]) {
                    stat[2]++;
                    continue;
                }
                auto a = cells[i];
                Cell b;
                if (proliferate && u < loss[i] + birth[i] && propose(i, a, b)) {
                    emit(b, i);
                    stat[1]++;
                }
                emit(a, i);
            }
        } else {
            // Observer-only count-matched intervention, never used for learning
            // or autonomous growth. Reallocate exactly B births and D deaths.
            vector<pair<float, int>> keys;
            vector<char> action(n, 0);
            vector<Cell> daughters(n);
            auto remaining = cells;
            for (int i = 0; i < n; i++) {
                float prob = loss[i] / (1 + birth[i] + loss[i]);
                keys.emplace_back(-logf(1 - uni(intervention)) / prob, i);
            }
            if (quota[2] > 0) {
                partial_sort(keys.begin(), keys.begin() + quota[2], keys.end());
                for (int k = 0; k < quota[2]; k++)
                    action[keys[k].second] = -1;
            }
            stat[2] = quota[2];
            keys.clear();
            for (int i = 0; i < n; i++)
                if (!action[i]) {
                    float prob = uniform ? 1.f : birth[i] / (1 + birth[i]);
                    keys.emplace_back(-logf(1 - uni(intervention)) / prob, i);
                }
            // Weighted sampling without replacement, still enforcing space constraints.
            if (quota[1] > 0) {
                make_heap(keys.begin(), keys.end(), greater<pair<float, int>>());
                while (stat[1] < quota[1] && !keys.empty()) {
                    int i = keys.front().second;
                    pop_heap(keys.begin(), keys.end(), greater<pair<float, int>>());
                    keys.pop_back();
                    if (propose(i, remaining[i], daughters[i])) {
                        action[i] = 1;
                        stat[1]++;
                    }
                }
            }
            for (int i = 0; i < n; i++)
                if (action[i] >= 0) {
                    if (action[i])
                        emit(daughters[i], i);
                    emit(remaining[i], i);
                }
        }
        cells.swap(next);
        state.swap(future);
    }
    void right(int *stat) {
        double x = 0;
        for (auto &a : cells)
            x += a.p.x;
        x = x / cells.size() + .2;
        int keep = 0;
        for (int i = 0; i < int(cells.size()); i++) {
            if (cells[i].p.x > x) {
                stat[3]++;
                continue;
            }
            cells[keep] = cells[i];
            state[keep] = state[i];
            parents[keep++] = parents[i];
        }
        cells.resize(keep);
        state.resize(keep);
        parents.resize(keep);
    }
};
// Experimental switches are set outside the cell program.
extern "C" int simulate5(unsigned seed, const float *cfg, const float *weights, const float *opts,
                         int end, int cut, int bleach, int move_until, int grow_until,
                         int talk_until, int mix_after, int cap, const int *record, float *out,
                         int *src, int *log, const int *quota, int uniform) {
    Tissue g(seed, cfg, weights, opts);
    int count = 0;
    for (int t = 0; t <= end; t++) {
        int *row = log + 4 * t;
        if (t)
            g.tick(row, t <= move_until, t <= grow_until, t <= talk_until, t > mix_after,
                   quota ? quota + t * 4 : nullptr, uniform);
        if (quota && row[1] != quota[t * 4 + 1])
            return -2;
        if (g.cells.empty() || int(g.cells.size()) > cap)
            return -1;
        if (t == cut)
            g.right(row);
        if (t == bleach)
            for (auto &z : g.state)
                z.emit = z.pigment = Channels{};
        row[0] = g.cells.size();
        if (!record[t])
            continue;
        for (int j = 0; j < row[0]; j++) {
            auto &a = g.cells[j];
            auto &v = g.state[j];
            Vec mot = t ? g.active[g.parents[j]] : Vec{};
            float values[] = {a.p.x,     a.p.y,     a.h[0],       a.h[1],       a.h[2],
                              mot.x,     mot.y,     v.pigment[0], v.pigment[1], v.pigment[2],
                              v.emit[0], v.emit[1], v.emit[2]};
            copy_n(values, 13, out + 13 * count);
            src[count++] = g.parents[j];
        }
    }
    return count;
}
