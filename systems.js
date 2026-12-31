// All three systems are simulated here, without remote services.
(function () {
  "use strict";
  const tau = Math.PI * 2;
  function rng(s) {
    return () => ((s = Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

  function glow(ctx, x, y, r, alpha, color = "173,214,255") {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, "rgba(" + color + "," + alpha + ")");
    g.addColorStop(0.18, "rgba(" + color + "," + alpha * 0.45 + ")");
    g.addColorStop(1, "rgba(" + color + ",0)");
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  function sky() {
    const el = document.querySelector("#sky"),
      ctx = el.getContext("2d");
    const ratio = Math.min(devicePixelRatio, 1.7),
      w = el.clientWidth,
      h = el.clientHeight;
    el.width = w * ratio;
    el.height = h * ratio;
    ctx.scale(ratio, ratio);
    const random = rng(461);
    for (let k = 0; k < Math.round((w * h) / 1200); k++) {
      const x = w * random(),
        y = h * random(),
        r = 0.24 + 0.73 * random() ** 4,
        light = random() ** 4;
      ctx.fillStyle = "rgba(177,207,244," + (0.11 + light * 0.59) + ")";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, tau);
      ctx.fill();
    }
    for (let k = 0; k < (w * h) / 56000; k++) {
      const x = w * random(),
        y = h * random(),
        r = 0.52 + random() * 0.67;
      glow(ctx, x, y, r * 7, 0.22);
      ctx.fillStyle = "#cee6ffe3";
      ctx.beginPath();
      ctx.arc(x, y, r, 0, tau);
      ctx.fill();
    }
  }
  const orbit = [1.66, -2.39, 2.14, -1.03, -0.41];
  // Accumulate the occupation measure of a changing De Jong map.
  class Attractor {
    constructor(ctx, n, preview = false) {
      this.ctx = ctx;
      this.n = n;
      this.r = rng(28117);
      this.t = 0;
      this.pt = null;
      this.x = 0.61;
      this.y = 0.07;
      this.a = 0;
      this.b = 0;
      this.p = orbit;
      this.dx = 0;
      this.dy = 0;
      this.buf = new Float32Array(n * n);
      this.im = ctx.createImageData(n, n);
      this.sample(true);
    }
    reset() {
      this.t = 0;
      this.r = rng(28117);
      this.x = 0.61;
      this.y = 0.07;
      this.dx = this.dy = this.a = this.b = 0;
      this.pt = null;
      this.buf.fill(0);
      this.sample(true);
    }
    set(i, v) {
      if (i === 0) this.a = v;
      else this.b = v;
      this.buf.fill(0);
      this.sample(true);
    }
    touch(p) {
      this.pt = p;
    }
    sample(initial = false) {
      const n = this.n,
        buf = this.buf,
        r = this.r;
      let x = this.x,
        y = this.y,
        t = this.t;
      const [a0, b0, c0, d0, ang] = this.p;
      const a = a0 + this.a + 0.045 * Math.sin(0.39 * t) + this.dx;
      const b = b0 + 0.027 * Math.sin(0.24 * t) + this.dy;
      const c = c0 + this.b + 0.05 * Math.sin(0.29 * t);
      const d = d0 + 0.048 * Math.sin(0.33 * t);
      const cos = Math.cos(ang + 0.055 * Math.sin(t * 0.27)),
        sin = Math.sin(ang + 0.055 * Math.sin(t * 0.27));
      const count = initial
        ? Math.round(n * n * 0.87)
        : Math.round(n * n * 0.055);
      const scale = n * 0.18;
      for (let k = 0; k < count; k++) {
        let u = Math.sin(a * y) - Math.cos(b * x),
          v = Math.sin(c * x) - Math.cos(d * y);
        x = u;
        y = v;
        let s = (u * cos - v * sin) * scale + 0.54 * n;
        let q = (u * sin + v * cos) * scale + 0.569 * n;
        // A sparse, diffuse halo samples the same orbit with a wider point spread.
        let halo = r();
        if (halo < 0.103) {
          let sig = n * (0.005 + 0.072 * r() ** 3);
          s += (r() + r() + r() - 1.5) * sig;
          q += (r() + r() + r() - 1.5) * sig;
        }
        if (s < 1 || q < 1 || s >= n - 1 || q >= n - 1) continue;
        const i = s | 0,
          j = q | 0,
          h = i + j * n,
          weight = halo < 0.103 ? 0.42 : 0.83;
        let e = s - i,
          f = q - j;
        buf[h] += weight * (1 - e) * (1 - f);
        buf[h + 1] += weight * e * (1 - f);
        buf[h + n] += weight * (1 - e) * f;
        buf[h + n + 1] += weight * e * f;
      }
      this.x = x;
      this.y = y;
      const data = this.im.data;
      for (let i = 0, j = 0; i < buf.length; i++, j += 4) {
        const v = buf[i];
        buf[i] = v * 0.937;
        if (v < 0.012) {
          data[j + 3] = 0;
          continue;
        }
        const u = v / (v + 4.1),
          l = v / (v + 1.35);
        data[j] = 106 + u * 142;
        data[j + 1] = 157 + u * 96;
        data[j + 2] = 214 + u * 41;
        data[j + 3] = l * 250;
      }
      const ctx = this.ctx;
      ctx.putImageData(this.im, 0, 0);
      ctx.globalCompositeOperation = "lighter";
      // Bright individual tracers are selected from the much denser distribution.
      const spar = rng(3217);
      for (let k = 0; k < n * 2.8; k++) {
        const px = spar() * n,
          py = spar() * n,
          level = buf[(px | 0) + (py | 0) * n];
        if (level < 0.17) continue;
        const a = 0.067 + spar() ** 4 * 0.56,
          size = ((0.36 + spar() ** 5 * 0.95) * n) / 930;
        if (a > 0.54) glow(ctx, px, py, size * 7, 0.13);
        ctx.fillStyle = "rgba(186,225,255," + a + ")";
        ctx.beginPath();
        ctx.arc(px, py, size, 0, tau);
        ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    }
    frame(dt) {
      this.t += dt;
      const p = this.pt;
      this.dx += ((p ? (p.x - 0.5) * 0.37 : 0) - this.dx) * 0.079;
      this.dy += ((p ? (p.y - 0.5) * 0.32 : 0) - this.dy) * 0.079;
      this.sample();
    }
  }

  // Two diffuse reagents. Reflecting edges and a nine-point stencil keep
  // material inside a circular culture. All updates read the previous field.
  class Reaction {
    constructor(ctx, n, preview = false) {
      this.ctx = ctx;
      this.n = n;
      this.side = preview ? 120 : 201;
      this.res = preview ? 2 : 3;
      this.sheet = document.createElement("canvas");
      this.sheet.width = this.sheet.height = this.side * this.res;
      this.ink = this.sheet.getContext("2d");
      const m = this.side;
      this.im = this.ink.createImageData(m * this.res, m * this.res);
      this.U = new Float32Array(m * m);
      this.V = new Float32Array(m * m);
      this.u = new Float32Array(m * m);
      this.v = new Float32Array(m * m);
      this.inside = new Uint8Array(m * m);
      this.cells = [];
      for (let j = 1; j < m - 1; j++)
        for (let i = 1; i < m - 1; i++) {
          if (Math.hypot(i - m / 2, j - m / 2) < m * 0.478) {
            let k = i + j * m;
            this.inside[k] = 1;
            this.cells.push(k);
          }
        }
      this.cells = Int32Array.from(this.cells);
      let offsets = [1, -1, m, -m, 1 + m, -1 + m, 1 - m, -1 - m];
      this.near = Int32Array.from(
        Array.from(this.cells).flatMap((k) =>
          offsets.map((d) => (this.inside[k + d] ? k + d : k)),
        ),
      );
      this.reset();
    }
    reset() {
      this.feed = 0.035;
      this.kill = 0.061;
      this.pt = null;
      this.U.fill(1);
      this.V.fill(0);
      const rnd = rng(8829);
      for (let q = 0; q < 84; q++) {
        let r = Math.sqrt(rnd()) * 0.45,
          angle = tau * rnd();
        this.drop(
          0.5 + Math.cos(angle) * r,
          0.5 + Math.sin(angle) * r,
          2.6 + rnd() * 3,
        );
      }
      this.advance(940);
      this.draw();
    }
    set(i, v) {
      if (i === 0) this.feed = v;
      else this.kill = v;
    }
    touch(p) {
      this.pt = p;
      if (p) {
        this.drop(0.5 + (p.x - 0.5) / 0.74, 0.5 + (p.y - 0.5) / 0.74, 5.2);
        this.draw();
      }
    }
    drop(x, y, r) {
      const m = this.side;
      x *= m;
      y *= m;
      for (
        let b = Math.max(1, Math.floor(y - r));
        b <= Math.min(m - 2, y + r);
        b++
      )
        for (
          let a = Math.max(1, Math.floor(x - r));
          a <= Math.min(m - 2, x + r);
          a++
        ) {
          const k = a + b * m;
          if (this.inside[k] && (a - x) ** 2 + (b - y) ** 2 < r * r) {
            this.U[k] = 0.37;
            this.V[k] = 0.44;
          }
        }
    }
    advance(count) {
      const near = this.near,
        cells = this.cells,
        f = this.feed,
        decay = this.feed + this.kill;
      for (let step = 0; step < count; step++) {
        const A = this.U,
          B = this.V,
          u = this.u,
          v = this.v;
        for (let i = 0, j = 0; i < cells.length; i++, j += 8) {
          let k = cells[i],
            a = A[k],
            b = B[k],
            r = a * b * b;
          const l0 = near[j],
            l1 = near[j + 1],
            l2 = near[j + 2],
            l3 = near[j + 3],
            l4 = near[j + 4],
            l5 = near[j + 5],
            l6 = near[j + 6],
            l7 = near[j + 7];
          const la =
            0.2 * (A[l0] + A[l1] + A[l2] + A[l3]) +
            0.05 * (A[l4] + A[l5] + A[l6] + A[l7]) -
            a;
          const lb =
            0.2 * (B[l0] + B[l1] + B[l2] + B[l3]) +
            0.05 * (B[l4] + B[l5] + B[l6] + B[l7]) -
            b;
          u[k] = a + 0.87 * la - r + f * (1 - a);
          v[k] = b + 0.435 * lb + r - decay * b;
        }
        this.U = u;
        this.V = v;
        this.u = A;
        this.v = B;
      }
    }
    draw() {
      const m = this.side,
        p = this.im.data,
        B = this.V,
        C = this.ctx,
        n = this.n;
      // Sample the continuous concentration at display resolution. Contours
      // are isovalues of the reaction field, not a separate pattern.
      const s = this.res,
        side = s * m;
      for (let i = 0; i < this.cells.length; i++) {
        const k = this.cells[i],
          cx = k % m,
          cy = Math.floor(k / m);
        const h0 = B[k],
          hx = B[k + 1] - h0,
          hy = B[k + m] - h0,
          hxy = B[k + m + 1] - B[k + m] - hx;
        const dx = B[k + 1] - B[k - 1],
          dy = B[k + m] - B[k - m];
        const x = (cx - m / 2) / (m * 0.48),
          y = (cy - m / 2) / (m * 0.48);
        const z = Math.sqrt(Math.max(0, 1 - x * x - y * y)),
          light = clamp(0.3 + 0.65 * z - 0.26 * x - 0.22 * y, 0.28, 1.17);
        for (let v = 0; v < s; v++)
          for (let u = 0; u < s; u++) {
            const j = 4 * ((cy * s + v) * side + cx * s + u);
            const t = h0 + (hx * u + hy * v) / s + (hxy * u * v) / (s * s);
            const edge1 = clamp(1 - Math.abs(t - 0.177) * 59, 0, 1);
            const edge2 = clamp(1 - Math.abs(t - 0.092) * 75, 0, 1);
            const g = clamp((t - 0.095) * 6.3, 0, 1);
            const bright =
              light *
              (0.31 +
                0.5 * g +
                clamp(-2.6 * (dx + dy), -0.29, 0.54) +
                0.65 * edge1 +
                0.51 * edge2);
            p[j] = 17 + 148 * bright;
            p[j + 1] = 52 + 171 * bright;
            p[j + 2] = 89 + 150 * bright;
            p[j + 3] = clamp(60 + g * 191 + 140 * edge1 + 98 * edge2, 0, 255);
          }
      }
      this.ink.putImageData(this.im, 0, 0);
      C.clearRect(0, 0, n, n);
      C.imageSmoothingEnabled = true;
      C.imageSmoothingQuality = "high";
      C.drawImage(this.sheet, n * 0.13, n * 0.13, n * 0.74, n * 0.74);
      C.strokeStyle = "rgba(171,223,239,.44)";
      C.lineWidth = 0.001 * n;
      C.beginPath();
      C.arc(n / 2, n / 2, n * 0.354, 0, tau);
      C.stroke();
    }
    frame() {
      this.advance(6);
      this.draw();
    }
  }

  // Each agent steers from nearby positions and velocities, plus a soft wall.
  class Flock {
    constructor(ctx, n, preview = false) {
      this.ctx = ctx;
      this.n = n;
      this.preview = preview;
      this.count = preview ? 305 : 650;
      this.reset();
    }
    reset() {
      const rnd = rng(9985);
      this.pt = null;
      this.align = 0.72;
      this.cohesion = 0.54;
      this.agents = Array.from({ length: this.count }, (_, i) => {
        let a = tau * rnd(),
          r = 0.338 * Math.sqrt(rnd()),
          b = rnd() * tau;
        return {
          x: r * Math.cos(a),
          y: r * Math.sin(a),
          u: Math.cos(b),
          v: Math.sin(b),
          speed: 0.0017 + rnd() * 0.0008,
          tail: [],
        };
      });
      for (let i = 0; i < 126; i++) this.advance(1);
      this.draw();
    }
    set(i, v) {
      if (i === 0) this.align = v;
      else this.cohesion = v;
    }
    touch(p) {
      this.pt = p;
    }
    advance(s) {
      const agents = this.agents;
      for (const a of agents) {
        let ax = 0,
          ay = 0,
          cx = 0,
          cy = 0,
          sx = 0,
          sy = 0,
          w = 0;
        for (const b of agents) {
          let x = b.x - a.x,
            y = b.y - a.y,
            q = x * x + y * y;
          if (q > 0.0036 || q === 0) continue;
          ax += b.u;
          ay += b.v;
          cx += x;
          cy += y;
          w++;
          if (q < 0.00026) {
            const f = (0.0162 - Math.sqrt(q)) / (q + 0.00001);
            sx -= f * x;
            sy -= f * y;
          }
        }
        let u = a.u,
          v = a.v;
        if (w) {
          u +=
            s *
            (0.042 * this.align * (ax / w - u) +
              (this.cohesion * 2.1 * cx) / w +
              0.038 * sx);
          v +=
            s *
            (0.042 * this.align * (ay / w - v) +
              (this.cohesion * 2.1 * cy) / w +
              0.038 * sy);
        }
        const r = Math.hypot(a.x, a.y),
          edge = clamp((r - 0.292) / 0.084, 0, 1);
        u -= s * edge * a.x * 0.53;
        v -= s * edge * a.y * 0.53;
        if (this.pt) {
          const dx = a.x - this.pt.x + 0.5,
            dy = a.y - this.pt.y + 0.5;
          const g =
            s * 4.5 * clamp(1 - Math.sqrt(dx * dx + dy * dy) / 0.18, 0, 1);
          u += dx * g;
          v += dy * g;
        }
        const len = Math.hypot(u, v) || 1;
        a.du = u / len;
        a.dv = v / len;
      }
      for (const a of agents) {
        a.u = a.du;
        a.v = a.dv;
        a.x += s * a.u * a.speed;
        a.y += s * a.v * a.speed;
        a.tail.push([a.x, a.y]);
        if (a.tail.length > 57) a.tail.shift();
      }
    }
    draw() {
      const c = this.ctx,
        n = this.n;
      c.clearRect(0, 0, n, n);
      c.save();
      c.translate(n / 2, n / 2);
      c.scale(n, n);
      c.lineCap = "round";
      for (let k = 0; k < 8; k++) {
        c.lineWidth = (0.00083 + 0.00013 * k) * (this.preview ? 1.85 : 1);
        c.strokeStyle = "rgba(156,204,241," + (0.035 + 0.0075 * k * k) + ")";
        c.beginPath();
        for (const a of this.agents) {
          const start = a.tail[k * 7],
            end = a.tail[k * 7 + 7];
          c.moveTo(...start);
          c.lineTo(...end);
        }
        c.stroke();
      }
      c.lineWidth = this.preview ? 0.0045 : 0.00255;
      c.strokeStyle = "#e4faff";
      c.beginPath();
      for (const a of this.agents) {
        c.moveTo(a.x, a.y);
        c.lineTo(a.x - 0.004 * a.u, a.y - 0.004 * a.v);
      }
      c.stroke();
      c.restore();
    }
    frame(dt) {
      this.advance(clamp(dt * 31, 0.4, 1.65));
      this.draw();
    }
  }
  window.Garden = { Attractor, Reaction, Flock, sky };
})();
