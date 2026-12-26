// Line icons on a 24 unit grid. A second path is filled.
const paths = {
  library: ["M4 5h6l2 2 2-2h6v14h-6l-2 2-2-2H4zM12 7v14"],
  vocabulary: ["M5 4h14v16H5zM9 9h6M9 13h6"],
  settings: ["M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6h4V4zM7 14v6h4v-6z"],
  search: ["M10.5 4.5a6 6 0 1 0 0 12a6 6 0 0 0 0-12zM15 15l5 5"],
  forward: ["M9 5l7 7-7 7"],
  back: ["M15 5l-7 7 7 7"],
  pause: ["M8 5v14M16 5v14"],
  play: ["M7 5l12 7-12 7z"],
  previous: ["M18 6l-9 6 9 6zM6 6v12"],
  next: ["M6 6l9 6-9 6zM18 6v12"],
  close: ["M6 6l12 12M18 6L6 18"],
  save: ["M6 4h12v16l-6-4-6 4z"],
  saved: ["M6 4h12v16l-6-4-6 4z", "M6 4h12v16l-6-4-6 4z"],
  more: ["", "M4 10.5h3v3H4zM10.5 10.5h3v3h-3zM17 10.5h3v3h-3z"],
  translate: ["M4 6h10M9 4v2M12 6c-1 4-4 7-8 9M6 9c1 3 4 5 6 6M13 20l4-10 4 10M14.5 17h5"],
  sound: ["M4 9v6h4l5 4V5L8 9zM16 9c1.5 2 1.5 4 0 6"],
  text: ["M4 7V5h10v2M9 5v14M7 19h4M15 12v-1h6v1M18 11v8M17 19h2"],
  unread: ["M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14z"],
  progress: ["M12 5a7 7 0 1 0 0 14a7 7 0 0 0 0-14z", "M12 5a7 7 0 0 1 0 14z"],
  read: ["M5 12l5 5 9-10"],
};
const make = (tag, attributes) => {
  const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [k, v] of Object.entries(attributes)) e.setAttribute(k, v);
  return e;
};
// Icons are decoration. The control around one has the name.
export function icon(name) {
  const svg = make("svg", {
    viewBox: "0 0 24 24",
    class: "icon",
    "aria-hidden": "true",
  });
  const [line, fill] = paths[name];
  svg.append(make("path", { d: line }));
  if (fill) svg.append(make("path", { d: fill, class: "fill" }));
  return svg;
}
