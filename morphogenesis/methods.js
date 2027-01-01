const $ = (id) => document.getElementById(id);
async function fetchText(path) {
  const r = await fetch(new URL("./model/" + path + "?v=5", import.meta.url));
  if (!r.ok) throw Error("Unavailable source");
  return r.text();
}
const files = {};
const parts = {
  motion: ["transport.cpp", 121, 129],
  division: ["transport.cpp", 156, 194],
  color: ["transport.cpp", 81, 113],
  contact: ["live.cpp", 91, 145],
  fit: ["fit.py", 115, 184],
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
$("reader").addEventListener("toggle", () => {
  if (!active && $("reader").open) read("motion");
});
