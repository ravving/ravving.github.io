/*
 * ravving's API map: the classes of ravving and libravving and the links between them.
 * Copyright (C) 2026 Camilo Higuita <milo.h@aol.com>
 * SPDX-License-Identifier: GPL-3.0-or-later
 *
 * Copied into site/api/ by tools/build-api-docs.py, with map-data.js (window.ravMap), which
 * tools/build-api-map.py writes from the C++ sources:
 *   areas   [{id, label}]
 *   nodes   [{id, area, kind, file, line, brief, href, qml, bases, internal, lines, props,
 *             invokables, signals}]
 *   edges   [[from, to, kind, [member names]]]  kind: inherits, owns, holds, uses, signal,
 *           callback (a signal or a callback goes from its sender to its receiver)
 *   qmlRoots {context property: class}
 * The views are chosen by the address's hash: #areas, #class/NAME, #tree, #flows/FROM/TO,
 * #qml. Colours come from the stylesheet (style/ravving.css, "the API map"), so the light and
 * dark themes need nothing here.
 */
(function () {
  "use strict";
  var data = window.ravMap;
  var host = document.getElementById("api-map");
  if (!data || !host) return;

  var SVG = "http://www.w3.org/2000/svg";
  var KIND_TEXT = {
    inherits: ["inherits", "inherited by"],
    owns: ["owns", "owned by"],
    holds: ["holds a pointer to", "held by"],
    uses: ["uses in its API", "used in the API of"],
    signal: ["signals", "receives signals from"],
    callback: ["calls back", "is called back by"]
  };
  var nodes = {};
  data.nodes.forEach(function (n) { n.out = []; n.in = []; nodes[n.id] = n; });
  data.edges.forEach(function (e) {
    var link = { from: e[0], to: e[1], kind: e[2], labels: e[3] };
    nodes[e[0]].out.push(link);
    nodes[e[1]].in.push(link);
  });
  var areaLabel = {};
  data.areas.forEach(function (a) { areaLabel[a.id] = a.label; });
  var shown = { inherits: true, owns: true, holds: true, uses: true, signal: true, callback: true };
  var showInternal = false;

  // ---- small DOM helpers
  function el(tag, attrs, children) {
    var node = document.createElement(tag);
    for (var key in attrs || {}) {
      if (key === "text") node.textContent = attrs[key];
      else if (key === "on") for (var ev in attrs.on) node.addEventListener(ev, attrs.on[ev]);
      else if (attrs[key] !== undefined && attrs[key] !== null && attrs[key] !== false) node.setAttribute(key, attrs[key]);
    }
    (children || []).forEach(function (c) { if (c) node.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return node;
  }
  function svg(tag, attrs) {
    var node = document.createElementNS(SVG, tag);
    for (var key in attrs) node.setAttribute(key, attrs[key]);
    return node;
  }
  function short(id) { return id.replace(/^libravving::/, ""); }
  // a class's chip: its name moves the map to it, the arrow beside opens its reference page
  function docLink(n) {
    return el("a", { href: n.href, class: "map-doc", title: "Its reference page", "aria-label": short(n.id) + "'s reference page", text: "\u2197" });
  }
  function classLink(id, extra) {
    var n = nodes[id];
    return el("span", { class: "map-chip area-" + n.area + (extra ? " " + extra : "") }, [
      el("a", { href: "#class/" + encodeURIComponent(id), title: (n.brief || id) + " (" + n.file + ":" + n.line + ")", text: short(id) }),
      n.href ? docLink(n) : null
    ]);
  }
  function visible(n) { return showInternal || !n.internal; }

  // ---- the frame: the views' tabs, the link kinds' switches
  var tabs = el("nav", { class: "map-tabs", "aria-label": "Views" });
  [["areas", "Areas"], ["class", "Class"], ["tree", "Inheritance"], ["flows", "Flows"], ["qml", "From QML"]].forEach(function (t) {
    tabs.appendChild(el("a", { href: "#" + t[0], "data-view": t[0], text: t[1] }));
  });
  var kinds = el("div", { class: "map-kinds" });
  data.kinds.forEach(function (k) {
    var box = el("input", { type: "checkbox", checked: "checked", on: { change: function () { shown[k] = box.checked; render(); } } });
    kinds.appendChild(el("label", { class: "kind-" + k }, [box, el("span", { class: "swatch" }), k]));
  });
  var internalBox = el("input", { type: "checkbox", on: { change: function () { showInternal = internalBox.checked; render(); } } });
  kinds.appendChild(el("label", { title: "classes declared in a .cpp file: helpers of one class" }, [internalBox, "file-local classes"]));
  var view = el("div", { class: "map-view" });
  host.textContent = "";
  host.appendChild(tabs);
  host.appendChild(kinds);
  host.appendChild(view);

  // the class picker, shared by the class and flow views
  var list = el("datalist", { id: "map-classes" });
  data.nodes.forEach(function (n) { list.appendChild(el("option", { value: n.id })); });
  host.appendChild(list);
  function picker(value, placeholder, onPick) {
    var input = el("input", { type: "search", list: "map-classes", value: value || "", placeholder: placeholder, class: "map-pick", spellcheck: "false" });
    function pick() {
      var v = input.value.trim(), id = nodes[v] ? v : nodes["libravving::" + v] ? "libravving::" + v : null;
      if (id) onPick(id);
    }
    input.addEventListener("change", pick);
    input.addEventListener("keydown", function (e) { if (e.key === "Enter") pick(); });
    return input;
  }

  // ---- areas: each area's classes sized by their code, and the links between areas
  function renderAreas() {
    view.appendChild(el("p", { class: "map-note", text: "Every class, by area; a chip's size follows its size in lines. Pick one to see its links. The table under the areas counts the links from one area (row) to another (column)." }));
    var grid = el("div", { class: "map-areas" });
    var max = 1;
    data.nodes.forEach(function (n) { max = Math.max(max, n.lines); });
    data.areas.forEach(function (a) {
      var members = data.nodes.filter(function (n) { return n.area === a.id && visible(n); });
      if (!members.length) return;
      members.sort(function (x, y) { return y.lines - x.lines; });
      var lines = members.reduce(function (s, n) { return s + n.lines; }, 0);
      var card = el("section", { class: "map-area area-" + a.id }, [
        el("h3", {}, [a.label, el("span", { class: "mono", text: members.length + " classes · " + lines.toLocaleString("en") + " lines" })])
      ]);
      var chips = el("div", { class: "map-chips" });
      members.forEach(function (n) {
        var chip = classLink(n.id);
        chip.style.fontSize = (11 + 9 * Math.sqrt(n.lines / max)).toFixed(1) + "px";
        chips.appendChild(chip);
      });
      card.appendChild(chips);
      grid.appendChild(card);
    });
    view.appendChild(grid);
    // area to area
    var counts = {}, used = data.areas.filter(function (a) { return data.nodes.some(function (n) { return n.area === a.id; }); });
    data.edges.forEach(function (e) {
      if (!shown[e[2]]) return;
      var a = nodes[e[0]].area, b = nodes[e[1]].area;
      if (a === b) return;
      counts[a + ">" + b] = (counts[a + ">" + b] || 0) + 1;
    });
    var peak = 1;
    for (var key in counts) peak = Math.max(peak, counts[key]);
    var table = el("table", { class: "map-matrix" });
    var head = el("tr", {}, [el("th", { text: "from \\ to" })]);
    used.forEach(function (a) { head.appendChild(el("th", { title: a.label }, [el("span", { text: a.label })])); });
    table.appendChild(head);
    used.forEach(function (a) {
      var row = el("tr", {}, [el("th", { class: "area-" + a.id, text: a.label })]);
      used.forEach(function (b) {
        var c = counts[a.id + ">" + b.id] || 0;
        var cell = el("td", { text: c ? String(c) : "" });
        if (c) cell.style.setProperty("--w", (0.12 + 0.88 * c / peak).toFixed(2));
        if (c && a.id.indexOf("libravving") === 0 && b.id.indexOf("libravving") !== 0) cell.className = "wrong-way";
        row.appendChild(cell);
      });
      table.appendChild(row);
    });
    view.appendChild(el("h3", { text: "Links between areas" }));
    view.appendChild(table);
  }

  // ---- one class: what points at it on the left, what it points at on the right
  function renderClass(id) {
    if (!nodes[id]) id = "Studio";
    var n = nodes[id];
    var bar = el("div", { class: "map-bar" }, [picker(id, "a class…", function (pick) { location.hash = "class/" + encodeURIComponent(pick); })]);
    view.appendChild(bar);
    var facts = [n.file + ":" + n.line, n.lines.toLocaleString("en") + " lines"];
    if (n.props) facts.push(n.props + " properties");
    if (n.invokables) facts.push(n.invokables + " invokables");
    if (n.signals) facts.push(n.signals + " signals");
    var card = el("div", { class: "map-card area-" + n.area }, [
      el("h3", {}, [short(id), el("span", { class: "mono", text: areaLabel[n.area] + (n.internal ? " · file-local" : "") })]),
      n.brief ? el("p", { text: n.brief }) : null,
      el("p", { class: "mono", text: facts.join(" · ") }),
      n.qml ? el("p", { class: "mono" }, ["QML reaches it as ", el("code", { text: n.qml })]) : null,
      n.href ? el("p", {}, [el("a", { href: n.href, text: "Its reference page →" })]) : null
    ]);
    view.appendChild(card);
    function side(links, end, dir) {
      var groups = {};
      links.forEach(function (l) {
        var other = l[end];
        if (!shown[l.kind] || !visible(nodes[other])) return;
        (groups[l.kind] = groups[l.kind] || []).push(l);
      });
      return data.kinds.filter(function (k) { return groups[k]; }).map(function (k) {
        groups[k].sort(function (x, y) { return short(x[end]).localeCompare(short(y[end])); });
        return { kind: k, title: KIND_TEXT[k][dir], links: groups[k], end: end };
      });
    }
    var left = side(n.in, "from", 1), right = side(n.out, "to", 0);
    drawEgo(n, left, right);
  }

  function drawEgo(n, left, right) {
    // the three columns share the article's width (never under 760 px: narrower scrolls)
    var width = Math.max(760, host.clientWidth), rowH = 24, headH = 26, centreW = 180;
    var gap = Math.round(width * 0.08), colW = Math.floor((width - centreW - 2 * gap) / 2);
    function height(groups) { return groups.reduce(function (h, g) { return h + headH + g.links.length * rowH; }, 0); }
    var h = Math.max(height(left), height(right), 120) + 20;
    var box = svg("svg", { viewBox: "0 0 " + width + " " + h, width: width, height: h, class: "map-ego", role: "img",
                           "aria-label": "The links of " + n.id });
    var cx = colW + gap, cy = h / 2;
    // the class in the middle opens its reference page, when it has one
    var centre = n.href ? svg("a", { href: n.href, class: "centre linked area-" + n.area }) : svg("g", { class: "centre area-" + n.area });
    if (n.href) {
      var centreTip = svg("title", {});
      centreTip.textContent = short(n.id) + "'s reference page";
      centre.appendChild(centreTip);
    }
    centre.appendChild(svg("rect", { x: cx, y: cy - 22, width: centreW, height: 44, rx: 6 }));
    var label = svg("text", { x: cx + centreW / 2, y: cy + 5, "text-anchor": "middle" });
    label.textContent = short(n.id) + (n.href ? " \u2197" : "");
    centre.appendChild(label);
    var edges = svg("g", { class: "edges" });
    box.appendChild(edges);
    box.appendChild(centre);
    function column(groups, x, onLeft) {
      var y = 10;
      groups.forEach(function (g) {
        var head = svg("text", { x: onLeft ? x + colW : x, y: y + 17, class: "head kind-" + g.kind, "text-anchor": onLeft ? "end" : "start" });
        head.textContent = g.title + " (" + g.links.length + ")";
        box.appendChild(head);
        y += headH;
        g.links.forEach(function (l) {
          var other = l[g.end], on = nodes[other];
          var a = svg("a", { href: "#class/" + encodeURIComponent(other), class: "node area-" + on.area });
          var tip = svg("title", {});
          tip.textContent = other + (l.labels.length ? "\n" + l.labels.join(", ") : "") + (on.brief ? "\n" + on.brief : "");
          a.appendChild(tip);
          a.appendChild(svg("rect", { x: x, y: y + 2, width: colW, height: rowH - 5, rx: 4 }));
          var t = svg("text", { x: onLeft ? x + colW - 8 : x + 8, y: y + 16, "text-anchor": onLeft ? "end" : "start" });
          var via = l.labels.slice(0, 2).join(", ") + (l.labels.length > 2 ? "…" : ""), room = Math.max(0, Math.floor((colW - 16) / 7) - short(other).length - 2 - (on.href ? 3 : 0));
          var name = svg("tspan", {});
          name.textContent = short(other);
          t.appendChild(name);
          if (via && room > 3) {
            // the member names the link goes through, beside the class, as far as they fit
            var span = svg("tspan", { class: "via", dx: onLeft ? 0 : 10 });
            span.textContent = via.length > room ? via.slice(0, room - 1) + "…" : via;
            if (onLeft) { t.insertBefore(span, name); name.setAttribute("dx", 10); } else t.appendChild(span);
          }
          a.appendChild(t);
          box.appendChild(a);
          if (on.href) {
            // at the row's outer end, away from the edges: the class's reference page
            var doc = svg("a", { href: on.href, class: "doc", "aria-label": short(other) + "'s reference page" });
            var docTip = svg("title", {});
            docTip.textContent = short(other) + "'s reference page";
            doc.appendChild(docTip);
            doc.appendChild(svg("rect", { x: onLeft ? x : x + colW - 22, y: y + 2, width: 22, height: rowH - 5, rx: 4 }));
            var arrow = svg("text", { x: onLeft ? x + 11 : x + colW - 11, y: y + 16, "text-anchor": "middle" });
            arrow.textContent = "\u2197";
            doc.appendChild(arrow);
            box.appendChild(doc);
          }
          var sx = onLeft ? x + colW : x, sy = y + rowH / 2 - 1, ex = onLeft ? cx : cx + centreW;
          var mid = (sx + ex) / 2;
          edges.appendChild(svg("path", { d: "M" + sx + "," + sy + " C" + mid + "," + sy + " " + mid + "," + cy + " " + ex + "," + cy,
                                          class: "kind-" + g.kind }));
          y += rowH;
        });
      });
    }
    column(left, 0, true);
    column(right, cx + centreW + gap, false);
    var wrap = el("div", { class: "map-scroll" });
    wrap.appendChild(box);
    view.appendChild(wrap);
    if (!left.length && !right.length) view.appendChild(el("p", { class: "map-note", text: "No links of the kinds shown." }));
  }

  // ---- inheritance: the trees under each outside base (QObject, QAbstractListModel…)
  function renderTree() {
    view.appendChild(el("p", { class: "map-note", text: "Each class under what it inherits; the outside bases (Qt's, std's) head the trees. A class with two bases is listed under each." }));
    var children = {}, roots = {};
    data.nodes.forEach(function (n) {
      if (!visible(n)) return;
      var inside = n.out.filter(function (l) { return l.kind === "inherits"; }).map(function (l) { return l.to; });
      inside.forEach(function (b) { (children[b] = children[b] || []).push(n.id); });
      if (!inside.length) {
        var outside = n.bases.length ? n.bases : ["(no base)"];
        outside.forEach(function (b) { if (!nodes[b] && !nodes["libravving::" + b]) (roots[b] = roots[b] || []).push(n.id); });
      }
    });
    function branch(id) {
      var kids = (children[id] || []).slice().sort();
      var item = el("li", {}, [classLink(id)]);
      if (kids.length) item.appendChild(el("ul", {}, kids.map(branch)));
      return item;
    }
    var order = Object.keys(roots).sort(function (a, b) {
      var deep = function (k) { return roots[k].some(function (id) { return children[id]; }) ? 0 : 1; };
      return deep(a) - deep(b) || roots[b].length - roots[a].length || a.localeCompare(b);
    });
    order.forEach(function (base) {
      var ids = roots[base].slice().sort();
      var deep = ids.some(function (id) { return children[id]; });
      var details = el("details", { class: "map-tree", open: deep || ids.length < 12 ? "open" : null }, [
        el("summary", {}, [el("code", { text: base }), " · " + ids.length])
      ]);
      details.appendChild(el("ul", {}, ids.map(branch)));
      view.appendChild(details);
    });
  }

  // ---- flows: the shortest way from one class to another, or everything a class reaches
  function renderFlows(from, to) {
    var only = el("label", {}, [el("input", { type: "checkbox", id: "map-flow-signals", checked: flowSignals ? "checked" : null,
                                               on: { change: function (e) { flowSignals = e.target.checked; render(); } } }), " signals and callbacks only"]);
    view.appendChild(el("div", { class: "map-bar" }, [
      picker(from, "from…", function (pick) { location.hash = "flows/" + encodeURIComponent(pick) + (to ? "/" + encodeURIComponent(to) : ""); }),
      el("span", { text: "→" }),
      picker(to, "to… (empty: what it reaches)", function (pick) { location.hash = "flows/" + encodeURIComponent(from || "Studio") + "/" + encodeURIComponent(pick); }),
      only
    ]));
    if (!from || !nodes[from]) {
      view.appendChild(el("p", { class: "map-note", text: "Pick where a flow starts: a signal goes from its sender to its receiver, a callback from the library to the class that set it. With no end, the classes it reaches, step by step." }));
      return;
    }
    function follow(link) { return shown[link.kind] && (!flowSignals || link.kind === "signal" || link.kind === "callback") && link.kind !== "inherits"; }
    var seen = {}, prev = {}, layer = [from], layers = [];
    seen[from] = true;
    while (layer.length && layers.length < 8) {
      var next = [];
      layer.forEach(function (id) {
        nodes[id].out.forEach(function (l) {
          if (!follow(l) || seen[l.to] || !visible(nodes[l.to])) return;
          seen[l.to] = true;
          prev[l.to] = l;
          next.push(l.to);
        });
      });
      if (next.length) layers.push(next);
      layer = next;
    }
    if (to && nodes[to]) {
      if (!prev[to]) { view.appendChild(el("p", { class: "map-note", text: short(from) + " does not reach " + short(to) + " through the links shown." })); return; }
      var path = [], at = to;
      while (at !== from) { path.unshift(prev[at]); at = prev[at].from; }
      var chain = el("ol", { class: "map-path" });
      chain.appendChild(el("li", {}, [classLink(from)]));
      path.forEach(function (l) {
        chain.appendChild(el("li", { class: "step kind-" + l.kind }, [el("span", { text: KIND_TEXT[l.kind][0] + (l.labels.length ? " · " + l.labels.join(", ") : "") })]));
        chain.appendChild(el("li", {}, [classLink(l.to)]));
      });
      view.appendChild(chain);
      return;
    }
    if (!layers.length) { view.appendChild(el("p", { class: "map-note", text: short(from) + " reaches no class through the links shown." })); return; }
    var cols = el("div", { class: "map-layers" });
    layers.forEach(function (ids, i) {
      ids.sort(function (a, b) { return short(a).localeCompare(short(b)); });
      var col = el("section", {}, [el("h4", { text: (i + 1) + (i ? " steps" : " step") + " · " + ids.length })]);
      ids.forEach(function (id) {
        var l = prev[id];
        var row = el("div", { class: "kind-" + l.kind, title: short(l.from) + " " + KIND_TEXT[l.kind][0] + " " + short(id) + (l.labels.length ? ": " + l.labels.join(", ") : "") }, [
          el("a", { href: "#flows/" + encodeURIComponent(from) + "/" + encodeURIComponent(id), class: "swatch", "aria-label": "the way there" }),
          classLink(id)
        ]);
        col.appendChild(row);
      });
      cols.appendChild(col);
    });
    view.appendChild(cols);
  }
  var flowSignals = true;

  // ---- QML: the context properties, and every class their properties lead to
  function renderQml() {
    view.appendChild(el("p", { class: "map-note", text: "What the QML in qml/ starts from: the context properties main.cpp (and the setup program's) sets, then each class a typed property leads to, with the first path found. The QML types registered with QML_ELEMENT start paths too." }));
    var table = el("table", { class: "map-qml" }, [el("tr", {}, [el("th", { text: "In QML" }), el("th", { text: "Class" }), el("th", { text: "Area" })])]);
    data.nodes.filter(function (n) { return n.qml; }).sort(function (a, b) {
      var da = a.qml.split(".").length, db = b.qml.split(".").length;
      return da - db || a.qml.localeCompare(b.qml);
    }).forEach(function (n) {
      table.appendChild(el("tr", {}, [el("td", {}, [el("code", { text: n.qml })]), el("td", {}, [classLink(n.id)]), el("td", { text: areaLabel[n.area] })]));
    });
    view.appendChild(table);
  }

  // ---- the address picks the view
  function render() {
    var parts = location.hash.replace(/^#/, "").split("/").map(decodeURIComponent);
    var name = parts[0] || "areas";
    view.textContent = "";
    tabs.querySelectorAll("a").forEach(function (a) { a.classList.toggle("on", a.getAttribute("data-view") === name); });
    if (name === "class") renderClass(parts[1]);
    else if (name === "tree") renderTree();
    else if (name === "flows") renderFlows(parts[1], parts[2]);
    else if (name === "qml") renderQml();
    else renderAreas();
  }
  window.addEventListener("hashchange", function () { render(); host.scrollIntoView({ block: "start" }); });
  var resizing = 0, lastWidth = host.clientWidth;
  window.addEventListener("resize", function () {
    clearTimeout(resizing);
    resizing = setTimeout(function () { if (host.clientWidth !== lastWidth) { lastWidth = host.clientWidth; render(); } }, 200);
  });
  render();
})();
