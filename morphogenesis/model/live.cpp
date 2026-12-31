// Continuous growth. Only the spatial indexing and 2-D arithmetic from local_position
// are reused. The particle controller takes no time, origin or spatial address.
#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <random>
#include <vector>
using namespace std;
struct Vec {
    float x = 0, y = 0;
    Vec operator+(Vec b) const { return {x + b.x, y + b.y}; }
    Vec operator-(Vec b) const { return {x - b.x, y - b.y}; }
    Vec operator*(float k) const { return {x * k, y * k}; }
    Vec &operator+=(Vec b) {
        x += b.x;
        y += b.y;
        return *this;
    }
    Vec &operator-=(Vec b) {
        x -= b.x;
        y -= b.y;
        return *this;
    }
    float sq() const { return x * x + y * y; }
};
static float uni(mt19937 &g) { return (g() >> 8) * 0x1p-24f; }
struct Bins {
    static constexpr int N = 56;
    int top[N * N];
    vector<int> next;
    float scale;
    int bin(float x) const { return clamp(int(floor(x * scale)) + N / 2, 0, N - 1); }
    void reset(float r, int capacity) {
        scale = 1 / r;
        fill_n(top, N * N, -1);
        next.clear();
        next.reserve(capacity);
    }
    void add(Vec x) {
        int key = bin(x.x) + N * bin(x.y);
        next.push_back(top[key]);
        top[key] = int(next.size()) - 1;
    }
    template <typename Fn> void each(Vec x, Fn fn) const {
        int u = bin(x.x), v = bin(x.y);
        for (int y = max(0, v - 1); y <= min(N - 1, v + 1); y++)
            for (int k = max(0, u - 1); k <= min(N - 1, u + 1); k++)
                for (int j = top[y * N + k]; j >= 0; j = next[j])
                    fn(j);
    }
};
using Channels = array<float, 3>;
struct Cell {
    Vec p;
    Channels h{}, v{};
    float act = 0, inh = 0;
};
struct Contact {
    Vec force;
    Channels drive{}, delta{};
    float amount[6]{}, mass = 0, density = 0, excite = 0, inhibit = 0, den = 1;
};
struct Link {
    int a, b;
    float weight;
    int axis;
};
struct Settings {
    float radius, spacing, repel, adhesion, rate, spread, threshold, mortality, lower, cycles, diff,
        memory, loss, source, mode;
};
struct Model {
    Settings s;
    const float *chem, *rules;
    int nr;
    vector<Cell> cells, next;
    vector<Contact> sense;
    vector<Link> links;
    Bins hash;
    vector<Vec> children;
    vector<int> parents;
    mt19937 rng, tint, death, intervention;
    Model(const float *config, const float *law, const float *table, int terms, unsigned seed)
        : chem(law), rules(table), nr(terms), cells(1), rng(seed), tint(seed ^ 1123),
          death(seed ^ 531), intervention(seed ^ 865) {
        static_assert(sizeof(s) == 15 * sizeof(float));
        memcpy(&s, config, sizeof(s));
    }

    void observe() {
        hash.reset(s.radius, cells.size());
        sense.assign(cells.size(), Contact{});
        links.clear();
        float r2 = s.radius * s.radius;
        for (int i = 0; i < int(cells.size()); i++) {
            auto &a = cells[i];
            auto &u = sense[i];
            hash.each(a.p, [&](int j) {
                auto &b = cells[j];
                auto &v = sense[j];
                auto x = b.p - a.p;
                float rr = x.sq();
                if (rr >= r2)
                    return;
                float w = 1 - rr / r2;
                w *= w;
                u.mass += w;
                v.mass += w;

                float dx = x.x, dy = x.y, f = .5f * dx + .8660254f * dy, g = f - dx;
                float maxproj = max({abs(dx), abs(f), abs(g)});
                int sector = abs(dx) == maxproj  ? (dx > 0 ? 0 : 3)
                             : abs(f) == maxproj ? (f > 0 ? 1 : 4)
                                                 : (g > 0 ? 2 : 5);
                links.push_back({i, j, w, sector});
                u.amount[sector] += w;
                v.amount[(sector + 3) % 6] += w;
                if (rr < .0064f) {
                    float wt = 1 - rr / .0064f;
                    u.excite += wt * b.act;
                    v.excite += wt * a.act;
                    u.inhibit += wt * b.inh;
                    v.inhibit += wt * a.inh;
                    u.den += wt;
                    v.den += wt;
                }
                if (rr < 4 * s.spacing * s.spacing) {
                    float d = sqrtf(rr + 1.e-14f), q = d / s.spacing;
                    auto force = x * ((s.repel * max(0.f, 1 - q) -
                                       s.adhesion * max(0.f, 1 - 2 * abs(q - 1.5f))) /
                                      q);
                    u.force -= force;
                    v.force += force;
                    float rho = 1 - .25f * q * q;
                    u.density += rho;
                    v.density += rho;
                }
            });
            hash.add(a.p);
        }
        if (s.mode != 4)
            for (auto &e : links)
                e.weight /= max(1.f, max(sense[e.a].mass, sense[e.b].mass));
    }
    void react(bool local, bool cues) {
        if (s.mode == 4) {
            // Original 36-coefficient program, now running every physical step.
            for (int iter = 0; iter < int(s.cycles); ++iter) {
                for (auto &a : sense)
                    a.delta = {};
                if (local)
                    for (auto &e : links) {
                        auto &u = sense[e.a];
                        auto &v = sense[e.b];
                        for (int j = 0; j < 3; j++) {
                            u.delta[j] += e.weight * cells[e.b].h[j];
                            v.delta[j] += e.weight * cells[e.a].h[j];
                        }
                    }
                for (int i = 0; i < int(cells.size()); ++i) {
                    auto h = cells[i].h;
                    auto &t = sense[i];
                    auto m = h;
                    if (local && t.mass > 0)
                        for (int j = 0; j < 3; j++)
                            m[j] = t.delta[j] / t.mass;
                    for (int j = 0; j < 3; j++) {
                        const auto w = chem + 12 * j;
                        float r = w[0] + w[1] * h[j] + w[2] * m[j] + w[3] * m[(j + 1) % 3] +
                                  w[4] * h[j] * m[(j + 2) % 3] + w[5] * h[(j + 2) % 3];
                        if (cues)
                            for (int k = 0; k < 6; k++)
                                r += w[k + 6] * float(t.amount[k] == 0);
                        cells[i].h[j] = clamp(r, -4.f, 4.f);
                    }
                }
            }
            return;
        }
        if (cues && s.mode == 3) {
            for (const auto &e : links) {
                int k = e.axis % 3;
                float a = (e.axis < 3 ? 1.f : -1.f) * e.weight * s.source;
                for (int q = 0; q < 3; q++) {
                    float v = chem[q * 3 + k] * a;
                    sense[e.a].drive[q] += v;
                    sense[e.b].drive[q] -= v;
                }
            }
        } else
            for (auto &t : sense)
                if (cues) {
                    for (int k = 0; k < 3; k++) {
                        float a = t.amount[k], b = t.amount[k + 3];
                        float cue = (s.mode == 0   ? (a - b) / max(1.f, t.mass)
                                     : s.mode == 1 ? float((a > 0) - (b > 0))
                                                   : tanhf(.5f * (a - b)));
                        for (int q = 0; q < 3; q++)
                            t.drive[q] += chem[q * 3 + k] * cue * s.source;
                    }
                }
        for (int iter = 0; iter < int(s.cycles); iter++) {
            for (auto &a : sense)
                a.delta = {};
            if (local)
                for (auto &e : links) {
                    for (int j = 0; j < 3; j++) {
                        float flux = e.weight * (cells[e.b].h[j] - cells[e.a].h[j]);
                        sense[e.a].delta[j] += flux;
                        sense[e.b].delta[j] -= flux;
                    }
                }
            for (int i = 0; i < int(cells.size()); ++i) {
                auto &a = cells[i];
                auto &t = sense[i];
                for (int j = 0; j < 3; j++) {
                    auto v = s.memory * a.v[j] + s.diff * t.delta[j] + t.drive[j] - s.loss * a.h[j];
                    a.h[j] = clamp(a.h[j] + v, -2.f, 2.f);
                    a.v[j] = v;
                }
            }
        }
    }
    float response(const Cell &a) const {
        if (!nr)
            return 1;
        if (nr < 0) {
            float f = rules[0];
            for (int i = 0; i < -nr; i++) {
                auto c = rules + 1 + i * 5;
                float x = a.h[0] - c[0], y = a.h[1] - c[1], z = a.h[2] - c[2];
                float w = 1.f + (x * x + y * y + z * z) * c[3];
                f += c[4] / (w * w);
            }
            return f;
        }
        float f = rules[0];
        for (int k = 0; k < nr; k++) {
            auto r = rules + 1 + 5 * k;
            float z = r[0] * a.h[0] + r[1] * a.h[1] + r[2] * a.h[2];
            f += r[3] * cosf(z) + r[4] * sinf(z);
        }
        return f;
    }
    void step(int mask, int *info) {
        observe();
        react(mask != 1, mask != 2);
        int n = cells.size();
        hash.reset(s.spacing, n * 2);
        for (int i = 0; i < n; i++) {
            auto &a = cells[i];
            auto &input = sense[i];
            a.p += input.force;
            hash.add(a.p);
            if (uni(tint) < .5f) {
                float u = a.act, v = a.inh;
                float m = (u + input.excite) / input.den, h = (v + input.inhibit) / input.den;
                a.act += .095f * (1 / (1 + expf(26 * (1.31f * v + .06f - .6f * u - .4f * m))) - u);
                a.inh += .145f * (u - v) + .815f * (h - v);
            }
        }
        next.clear();
        parents.clear();
        children.clear();
        for (int i = 0; i < n; i++) {
            Cell a = cells[i];
            // Both random events are local. No synchronised birth or maturation window.
            bool check = uni(death) < s.mortality;
            bool propose = uni(rng) < s.rate && sense[i].density < 5;
            float f = (check || propose) ? response(a) : 1;
            if (check && f < s.lower && sense[i].density > 0) {
                info[2]++;
                continue;
            }
            if (propose && f > s.threshold) {
                for (int k = 0; k < 4; k++) {
                    float theta = 6.2831853f * uni(rng);
                    auto d =
                        Vec{cosf(theta), sinf(theta)} * (s.spacing * (1.01f + s.spread * uni(rng)));
                    auto y = a.p + d;
                    bool ok = true;
                    hash.each(y, [&](int j) {
                        Vec q = j < n ? cells[j].p : children[j - n];
                        if ((y - q).sq() < .80f * s.spacing * s.spacing)
                            ok = false;
                    });
                    if (!ok)
                        continue;
                    Cell b = a;
                    b.p = y;
                    a.p -= d * .12f;
                    hash.add(y);
                    children.push_back(y);
                    next.push_back(b);
                    parents.push_back(i);
                    info[1]++;
                    break;
                }
            }
            next.push_back(a);
            parents.push_back(i);
        }
        cells.swap(next);
    }
};
extern "C" int trial(unsigned seed, const float *cfg, const float *chem, const float *table,
                     int count, const int *times, int nt, int cap, int mask, int treatment,
                     int onset, int cut, const float *shift, float *data, int *log, int *prev) {
    Model sys(cfg, chem, table, count, seed);
    sys.cells[0].p = {shift[0], shift[1]};
    sys.parents.push_back(-1);
    int total = 0, k = 0;
    for (int t = 0; t <= times[nt - 1]; t++) {
        int *ev = log + 4 * t;
        if (t > 0)
            sys.step(t > onset ? mask : 0, ev);
        auto &p = sys.cells;
        if (p.empty())
            return -1;
        if (int(p.size()) > cap)
            return -2;
        if (t == onset && treatment) {
            if (treatment == 2)
                for (int i = int(p.size()) - 1; i > 0; i--) {
                    int j = sys.intervention() % (i + 1);
                    swap(p[i].h, p[j].h);
                    swap(p[i].v, p[j].v);
                }
            if (treatment == 1)
                for (auto &a : p) {
                    a.h = {};
                    a.v = {};
                }
        }
        if (t == cut) {
            double cx = 0;
            for (auto &a : p)
                cx += a.p.x;
            cx = cx / p.size() + .2;
            int kept = 0;
            for (int i = 0; i < int(p.size()); i++) {
                if (p[i].p.x > cx) {
                    ev[3]++;
                    continue;
                }
                sys.parents[kept] = sys.parents[i];
                p[kept++] = p[i];
            }
            p.resize(kept);
        }
        ev[0] = p.size();
        if (t == times[k]) {
            for (int i = 0; i < int(p.size()); i++) {
                const auto &a = p[i];
                float row[] = {a.p.x, a.p.y, a.h[0], a.h[1], a.h[2],
                               a.act, a.inh, a.v[0], a.v[1], a.v[2]};
                copy_n(row, 10, data + 10 * total);
                prev[total++] = sys.parents[i];
            }
            k++;
        }
    }
    return total;
}
