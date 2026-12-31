// Only aggregate observations are used for this chart. No interpolation between seeds.
const chart = document.querySelector("#chart");
const rows = (await (await fetch("data/growth.csv")).text())
  .trim()
  .split("\n")
  .slice(1)
  .map((line) => line.split(",").map(Number));
let active = rows.findIndex((d) => d[0] === 160);
const fmt = (x) => (100 * x).toFixed(2) + "%";
function update() {
  const row = rows[active];
  const x = 40 + ((chart.clientWidth - 60) * row[0]) / 240;
  chart
    .querySelector(".cursor")
    .setAttribute("transform", "translate(" + x + " 0)");
  chart
    .querySelectorAll("circle")
    .forEach((c, i) =>
      c.setAttribute("cy", 26 + chart.h * (1 - row[[5, 3, 4][i]])),
    );
  const txt =
    "Step " +
    row[0] +
    "   ·   R² " +
    row[5].toFixed(4) +
    "   ·   Shape " +
    fmt(row[3]) +
    "   ·   Control " +
    fmt(row[4]);
  document.querySelector("#hoverReadout").textContent = txt;
  chart.setAttribute("aria-valuenow", active);
  chart.setAttribute("aria-valuetext", txt);
}
function draw() {
  const width = chart.clientWidth,
    h = (chart.h = Math.min(330, Math.max(198, Math.round(width * 0.35))));
  let x = (t) => 40 + (width - 60) * (t / 240),
    y = (v) => 26 + (1 - v) * h;
  let svg =
    '<svg aria-hidden="true" viewBox="0 0 ' +
    width +
    " " +
    (h + 77) +
    '" style="font:12px Manrope,sans-serif;fill:#a4b8d1">';
  for (const v of [0, 0.25, 0.5, 0.75, 1]) {
    svg +=
      '<path d="M40 ' +
      y(v) +
      "H" +
      (width - 20) +
      '" stroke="#283b53"/><text x="30" text-anchor="end" y="' +
      (y(v) + 4) +
      '">' +
      v +
      "</text>";
  }
  for (const t of [0, 60, 120, 180, 240])
    svg +=
      '<text text-anchor="middle" x="' +
      x(t) +
      '" y="' +
      (y(0) + 26) +
      '">' +
      t +
      "</text>";
  const colors = ["#a9c8ec", "#81e0c2", "#af9cd8"];
  for (const [index, channel] of [5, 3, 4].entries()) {
    svg +=
      '<polyline stroke="' +
      colors[index] +
      '" stroke-width="2.1" ' +
      (index === 2 ? 'stroke-dasharray="4 5"' : "") +
      ' points="' +
      rows.map((row) => x(row[0]) + "," + y(row[channel])).join(" ") +
      '" fill="none"/>';
  }
  svg +=
    '<g class="cursor"><path d="M0 16V' +
    (y(0) + 4) +
    '" stroke="#9aafcbaa" stroke-dasharray="3 3"/>' +
    colors
      .map(
        (color) =>
          '<circle r="5" stroke="#0b162b" stroke-width="2" fill="' +
          color +
          '"/>',
      )
      .join("") +
    "</g></svg>";
  chart.innerHTML = svg;
  update();
}
chart.setAttribute("role", "slider");
chart.tabIndex = 0;
chart.setAttribute("aria-label", "Observed growth by step");
chart.setAttribute("aria-valuemin", "0");
chart.setAttribute("aria-valuemax", rows.length - 1);
chart.onpointermove = chart.onpointerdown = (e) => {
  const t =
    (240 * (e.clientX - chart.getBoundingClientRect().left - 40)) /
    (chart.clientWidth - 60);
  let k = 0;
  rows.forEach((r, i) => {
    if (Math.abs(t - r[0]) < Math.abs(t - rows[k][0])) k = i;
  });
  active = k;
  update();
};
chart.onkeydown = (e) => {
  if (
    ![
      "Home",
      "End",
      "ArrowLeft",
      "ArrowDown",
      "ArrowRight",
      "ArrowUp",
    ].includes(e.key)
  )
    return;
  e.preventDefault();
  active =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? rows.length - 1
        : Math.max(
            0,
            Math.min(
              rows.length - 1,
              active + (["ArrowLeft", "ArrowDown"].includes(e.key) ? -1 : 1),
            ),
          );
  update();
};
new ResizeObserver(draw).observe(chart);
