// The grid displays the logged validation sweep. It never refits the
// simulator or substitutes validation figures for test-set measurements.
const $ = (id) => document.getElementById(id);
const pct = (value) => (100 * value).toFixed(2) + "%";
async function fetchText(path) {
  const r = await fetch("model/" + path);
  if (!r.ok) throw Error("Unavailable source " + path);
  return r.text();
}
async function trials() {
  const csv = await fetchText("selection.csv");
  const rows = csv
    .trim()
    .split("\n")
    .slice(1)
    .map((line) => {
      const [id, threshold, population, , early, late] = line
        .split(",")
        .map(Number);
      return {
        id,
        threshold,
        population,
        early,
        late,
        mean: (early + late) / 2,
      };
    });
  const winner = rows.reduce((a, b) => (b.mean > a.mean ? b : a));
  const grid = $("sweepGrid");
  for (const label of ["Rule", "0.50", "0.61", "0.72"]) {
    const header = document.createElement("span");
    header.textContent = label;
    grid.append(header);
  }
  function inspect(row) {
    const { id, threshold, population, early, late } = row;
    for (const r of rows) r.button.setAttribute("aria-pressed", row === r);
    $("trialTitle").textContent =
      "Rule " + id + (row === winner ? " · Selected" : "");
    $("trialParams").textContent =
      "Split above " +
      threshold.toFixed(2) +
      ". Loss below " +
      (threshold - 0.24).toFixed(2) +
      ".";
    $("trialScore").replaceChildren();
    for (const [key, value] of [
      ["IoU at step 180", pct(early)],
      ["IoU at step 240", pct(late)],
      ["Mean cells at 240", population.toLocaleString("en-US")],
    ]) {
      const line = document.createElement("div"),
        v = document.createElement("b");
      v.textContent = value;
      line.append(key, v);
      $("trialScore").append(line);
    }
    $("winner").disabled = row === winner;
  }
  for (const r of rows) {
    if (r.threshold === 0.5) {
      const name = document.createElement("span");
      name.textContent = r.id;
      grid.append(name);
    }
    const btn = (r.button = document.createElement("button"));
    btn.textContent = pct(r.mean);
    btn.setAttribute(
      "aria-label",
      "Rule " +
        r.id +
        ", split threshold " +
        r.threshold +
        ", mean IoU " +
        btn.textContent,
    );
    btn.style.backgroundColor =
      "rgba(93,203,184," + Math.max(0.04, (r.mean - 0.57) * 1.23) + ")";
    btn.onclick = () => inspect(r);
    grid.append(btn);
  }
  $("winner").onclick = () => inspect(winner);
  inspect(winner);
}
trials().catch(() => {
  $("sweepGrid").textContent = "Open the full results in the CSV below.";
});
const files = {};
const parts = {
  step: ["live.cpp", 246, 305],
  observe: ["live.cpp", 91, 145],
  react: ["live.cpp", 181, 224],
  response: ["live.cpp", 225, 237],
  fit: ["fit.py", 48, 81],
};
let active,
  excerpt = "";
async function read(part) {
  active = part;
  const [path, start, end] = parts[part];
  for (const b of document.querySelectorAll("[data-part]"))
    b.setAttribute("aria-pressed", b.dataset.part === part);
  const output = $("sourceText");
  $("fileLink").textContent = path + "  ·  " + start + "–" + end + "  ↗";
  $("fileLink").href =
    "https://github.com/garden-of-becoming/garden-of-becoming.github.io/blob/main/morphogenesis/model/" +
    path +
    "#L" +
    start +
    "-L" +
    end;
  $("copyCode").disabled = true;
  $("copyCode").textContent = "Copy excerpt";
  try {
    const source = await (files[path] ??= fetchText(path));
    if (part !== active) return;
    const lines = source.split("\n").slice(start - 1, end);
    excerpt = lines.join("\n");
    const tokens =
      /(\/\/.*|#.*|\b(?:if|for|range|return|else|def|auto|const|int|float|bool|void|true|false|break|continue|in|not|while|static)\b|\b\d+(?:\.\d*)?f?\b)/g;
    output.replaceChildren();
    for (let j = 0; j < lines.length; j++) {
      const line = document.createElement("span");
      line.dataset.num = start + j;
      for (const [k, text] of lines[j].split(tokens).entries()) {
        if (k % 2 === 0) line.append(text);
        else {
          const el = document.createElement("span");
          el.textContent = text;
          el.className = /^[#/]/.test(text)
            ? "comment"
            : /^\d/.test(text)
              ? "number"
              : "keyword";
          line.append(el);
        }
      }
      output.append(line, "\n");
    }
    output.parentElement.scrollTo(0, 0);
    $("copyCode").disabled = false;
  } catch {
    output.textContent = "Open the source file above or download the model.";
  }
}
$("copyCode").onclick = async () => {
  try {
    await navigator.clipboard.writeText(excerpt);
    $("copyCode").textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("sourceText"));
    const s = window.getSelection();
    s.removeAllRanges();
    s.addRange(range);
    $("copyCode").textContent = "Selected";
  }
};
for (const b of document.querySelectorAll("[data-part]"))
  b.onclick = () => read(b.dataset.part);
read("step");
