// A quiet command strip above the workspace: where you are, one way to find
// anything, the space's tabs, and the view controls. Agent state lives on the
// sidebar's Pinned header. Every colour is read from theme(), so this follows
// the Omarchy theme.

import { View, div, svg, image } from "gpui-kit";
import { h_flex, ScrollHandle } from "gpui-base";
import { spaces, panes, focused, theme, run, shared, setShared, layout, window, openOverlay, nextCommand } from "herdr";

// The palette and the sidebar both resolve a place's stored colour through
// this table (workspace-engine.js's MARK), not through theme().ansiN — keep
// the exact same tile in the bar.
const MARK = { ansi6: "#22a99a", ansi3: "#e3814f", ansi4: "#5b8def", ansi5: "#8b7cf6", ansi2: "#3fae6a", ansi1: "#d9649a" };
const FALLBACK = "ansi6";

// A theme colour with alpha; an eight-digit or named colour is already opaque,
// so it is left as it is instead of gaining a suffix that would invalidate it.
const wash = (c, a = "14") => (/^#[0-9a-fA-F]{6}$/.test(c ?? "") ? c + a : c);

// A tab's pill follows the default bar: an unnamed tab tracks its agent's live
// title, a name the person gave stays. Same rule as Herdr's own tabs mod.
const clean = (s) => (s ?? "").replace(/^[^\p{L}\p{N}\p{Ps}\p{Pi}]+/u, "").replace(/^\[ [!.] \] /, "").trim();

function tabLabel(tab, lead) {
  const prog = lead?.program?.name;
  const base = tab.named ? tab.name : prog ?? "Terminal";
  if (!lead?.program?.agent) return base;
  const live = clean(lead.title);
  // clean() would strip a path's leading ~ or /: test the title with only its status glyph gone.
  const path = /^[~/]|^[A-Za-z]:\\/.test((lead.title ?? "").replace(/^[^\p{L}\p{N}~/]+/u, ""));
  const telling = live && live !== lead.terminal && live !== prog && !path && !live.includes("@") && live.toLowerCase() !== lead.program.key;
  return (tab.name === prog || !tab.named) && telling ? live : base;
}

function find(node, id) {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const found = find(child, id);
    if (found) return found;
  }
  return null;
}

// Two states: the sidebar at its remembered width, or hidden. Showing ignores
// an old rail-width memory so a restart never opens a squeezed list.
function sidebarShown() {
  const node = find(layout(), "sidebar");
  return Boolean(node && !node.hidden);
}

function showSidebar() {
  const node = find(layout(), "sidebar");
  if (!node) return;
  // Already open: keep the width the person gave it. Only a hidden column needs
  // the remembered width back. Resizing a visible one made Alt+B — and every
  // command that asks the bar to show the list — snap it to an older size.
  if (!node.hidden) return;
  run("layout.show", { id: "sidebar" });
  const saved = shared("sidebar.width") ?? 268;
  run("layout.resize", { id: "sidebar", px: saved < 160 ? 268 : saved });
}

function toggleSidebar() {
  const node = find(layout(), "sidebar");
  if (!node) return;
  if (node.hidden) return showSidebar();
  setShared("sidebar.width", node.size?.px ?? 268);
  run("layout.hide", { id: "sidebar" });
}

// A place's name is the workspace-engine's rule; a mod cannot import another
// mod, so the bar reads the same pin list. A pinned place keeps the name it was
// pinned with — the pin's own name, else the folder it names — so a `cd` into a
// subfolder never renames it. An unpinned space is where its shell is: Herdr
// names it after the first terminal's live folder, so the app's own name is the
// one to show.
function placeName(space) {
  if (!space?.id) return space?.name ?? null;
  const pins = shared("spaces.pinned");
  const pin = Array.isArray(pins) ? pins.find((p) => p?.id === space.id) : null;
  if (!pin) return space.name ?? null;
  if (space.named) return space.name ?? null;
  const folder = String(pin.folder ?? "").replace(/\/+$/, "").split("/").pop() ?? "";
  const label = pin.named && pin.name ? pin.name : folder;
  return label || space.name || null;
}

// Keys that belong to the sidebar but must keep working while its block is
// hidden. Herdr delivers `<mod>.<command>` to shown copies only, and this bar
// is the copy that stays mounted, so the layout binds these to `command-bar.*`
// and the sidebar takes them from the shared relay on its timer. The frequent
// walk stays here, so a held Ctrl+J/K does not wait for that timer.
const RELAYED = new Set(["new_space", "worktree_new", "worktree_open", "worktree_remove", "close_space"]);

let steps = 0;

function walk(direction) {
  const token = `${direction}:${++steps}`;
  if (shared("search.open")) return setShared("search.move", token);
  if (shared("sidebar.kb")) return setShared("sidebar.move", token);
  run("pane.go", { direction });
}

// The sidebar's close rule: the last tab of a space is replaced by a fresh
// shell in the same space, so closing never jumps to another space's terminal.
function closeFocused(name) {
  const f = focused();
  const tabId = f?.tab;
  if (!tabId) return;
  const space = spaces().find((s) => s.tabs.some((t) => t.id === tabId));
  if (!space) return;
  if (name === "close_pane" && f.pane && panes().filter((p) => p.tab === tabId).length > 1) return run("pane.close", { pane: f.pane });
  if (space.tabs.length > 1) return run("tab.close", { id: tabId });
  run("tab.new", { space: space.id });
  run("tab.close", { id: tabId });
}

// The same close rule for a pill's ×: closing the last tab of a space puts a
// fresh shell there, so it never jumps the window to another space's terminal.
function closeTab(tab, space) {
  if (space.tabs.length > 1) return run("tab.close", { id: tab.id });
  run("tab.new", { space: space.id });
  run("tab.close", { id: tab.id });
}

// A split follows the agent, not its shell. An agent can move its session into
// a worktree while the shell stays in the repo's main checkout, so `pane.split`
// would open the new terminal in main. `terminal.open` with the session folder
// opens it in the worktree the agent is actually working in.
function split(direction) {
  const f = focused();
  const dirs = shared("workspace.agentDirs") ?? {};
  const clean = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "");
  const there = f?.terminal ? clean(dirs[f.terminal]) : "";
  if (there && there !== clean(f?.cwd)) {
    return run("terminal.open", { folder: there, place: direction });
  }
  run("pane.split", { direction });
}

// The sidebar's layout flip, with the same remembered panel width.
function flipLayout() {
  const tree = JSON.parse(JSON.stringify(layout() ?? {}));
  if (!Array.isArray(tree.children) || tree.children.length < 2) return;
  tree.children.reverse();
  const body = find(tree, "work-body");
  if (body?.type === "row" && Array.isArray(body.children) && body.children.length > 1) body.children.reverse();
  const panel = find(tree, "panel");
  if (panel) {
    if (!panel.hidden && (panel.size?.px ?? 0) >= (panel.min ?? 0)) setShared("panel.width", panel.size.px);
    else if ((panel.size?.px ?? 0) < (panel.min ?? 0)) panel.size.px = shared("panel.width") ?? 368;
  }
  run("layout.set", { layout: tree });
}

// Leave a command for the sidebar copy. A panel that has never been shown has
// no copy to take it, so only new_space gets an app fallback when the relay is
// not acknowledged.
function relay(command) {
  const n = (shared("agents.command")?.n ?? 0) + 1;
  setShared("agents.command", { c: command, n, at: Date.now() });
  return n;
}

function keycap(t, label) {
  return div()
    .flex_none()
    .h(16)
    .px(5)
    .flex()
    .items_center()
    .rounded(4)
    .bg(t.raised)
    .border(1)
    .border_color(t.border)
    .text_size(10)
    .text_color(t.dim)
    .child(label);
}

export default class CommandBar extends View {
  init(_props, cx) {
    try { this.panels = JSON.parse(localStorage.getItem("panels") ?? "{}"); } catch { this.panels = {}; }
    if (!this.panels || typeof this.panels !== "object" || Array.isArray(this.panels)) this.panels = {};
    this.scroll = ScrollHandle.new();
    this.pressed = null;
    this.swipe = { acc: 0, steps: 0, at: 0, last: 0 };
    this.activeTab = null;
    this.activeIndex = -1;
    // Keys bound to `command-bar.<command>` arrive here even while the sidebar
    // block is hidden, which `agents-list.*` commands do not.
    cx.spawn(async (cx) => {
      for (;;) {
        try {
          const c = await nextCommand();
          if (c === "cycle_sidebar") {
            toggleSidebar();
            cx.notify();
          }
          // Alt+B always asks for the list. Open a folded sidebar in this same
          // turn so its copy can answer the token on the next frame, instead of
          // waiting for its scan timer.
          if (c === "focus_sidebar") {
            // A panel that has never been shown starts on this press. Hand it
            // the token after it has started, or the new copy records the token
            // as its baseline and the first Alt+B only opens the column.
            const wasHidden = !shared("sidebar.kb");
            if (wasHidden) showSidebar();
            const ask = () => setShared("sidebar.focus", Date.now());
            if (wasHidden) cx.timer.after(120, ask); else ask();
          }
          if (c === "dir_down" || c === "dir_up") walk(c === "dir_down" ? "down" : "up");
          else if (c === "close_pane" || c === "close_tab") closeFocused(c);
          else if (c === "split_right" || c === "split_down") split(c === "split_right" ? "right" : "down");
          else if (c === "flip_layout") flipLayout();
          else if (RELAYED.has(c)) {
            const n = relay(c);
            if (c === "new_space") {
              // No sidebar copy yet (it has never been shown this launch): the
              // app command still makes the space instead of losing the key.
              // One second leaves the panel's 200 ms timer room to ack first.
              cx.timer.after(1000, () => {
                if (shared("agents.command.ack")?.n !== n) run("space.new");
              });
            } else {
              // Same start-hidden case for the worktree and close keys: open the
              // panel that owns them, then hand the command to the new copy.
              // A running copy acks within its 200 ms tick, so this never fires
              // in the normal hidden case.
              cx.timer.after(1000, () => {
                if (shared("agents.command.ack")?.n === n) return;
                showSidebar();
                cx.timer.after(250, () => relay(c));
              });
            }
          }
        } catch (e) {
          console.log(`command-bar: command failed: ${e}`);
        }
      }
    });
  }

  // One tab per wheel notch, as the default bar does. A touchpad or smooth
  // mouse sends many small events per gesture: a short swipe or one smoothed
  // notch switches one tab, a longer swipe keeps going a tab per 60 px, at most
  // one every 100 ms so each shows.
  wheel(e) {
    if (e.delta_lines) {
      if (e.delta_lines.y) run(e.delta_lines.y > 0 ? "tab.prev" : "tab.next");
      return;
    }
    const s = this.swipe, now = Date.now();
    if (e.touch_phase === "started" || now - s.at > 250 || e.delta.y * s.acc < 0) Object.assign(s, { acc: 0, steps: 0 });
    s.at = now;
    s.acc += e.delta.y;
    const need = s.steps ? 60 : 20;
    if (Math.abs(s.acc) < need || now - s.last < 100) return;
    s.acc -= Math.sign(s.acc) * need;
    s.steps++;
    s.last = now;
    run(e.delta.y > 0 ? "tab.prev" : "tab.next");
  }

  // The Files and Changes panel was owned by the sidebar's terminal list.
  // This bar stays mounted in all three sidebar modes, so it now keeps the
  // panel's per-space choice and offers the two buttons everywhere.
  syncPanel(space, panel, body, enabled) {
    if (!space || !panel) return;
    const now = panel.hidden ? null : body?.active ?? null;
    if (space.id !== this.space) {
      const first = this.space === undefined;
      this.space = space.id; this.pending = null;
      if (!(first && !(space.id in this.panels))) {
        const stored = this.panels[space.id] ?? null, want = enabled.includes(stored) ? stored : null;
        if (want !== now) {
          this.pending = { want, until: Date.now() + 1000 };
          if (want) { run("layout.select", { stack: "panel-body", child: want }); run("layout.show", { id: "panel" }); }
          else run("layout.hide", { id: "panel" });
          return;
        }
      }
    }
    if (this.pending) {
      if (this.pending.want !== now && Date.now() < this.pending.until) return;
      this.pending = null;
    }
    if (this.panels[space.id] === now) return;
    this.panels[space.id] = now;
    localStorage.setItem("panels", JSON.stringify(this.panels));
  }

  button(id, label, action, tip) {
    const t = theme();
    return div()
      .id(id)
      .h(28)
      .px(7)
      .flex_none()
      .flex()
      .items_center()
      .gap(6)
      .rounded(8)
      .text_color(t.muted)
      .hover((s) => s.bg(t.hover).text_color(t.foreground))
      .when(tip, (el) => el.tooltip(tip))
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click((_e, cx) => {
        cx.stop_propagation();
        action();
      })
      .child(label);
  }

  render() {
    const t = theme();
    const shown = sidebarShown();
    const here = spaces().find((s) => s.active);
    // The bar says where you are, by the same name the sidebar's row carries.
    const hereName = placeName(here);
    // The sidebar keeps each place's avatar colour by space id; use the same one
    // so the bar's tile is the space's icon, not the app's.
    const rawFill = here?.name === "~" ? null : (shared("space.colors") ?? {})[here?.id] ?? FALLBACK;
    const fill = !rawFill ? t.dim : rawFill.startsWith("#") ? rawFill : MARK[rawFill] ?? t[rawFill] ?? t.accent;
    const initial = [...(hereName ?? "")][0]?.toUpperCase() ?? "?";
    const panel = find(layout(), "panel"), body = find(layout(), "panel-body");
    const enabled = shared("workspace.panels") ?? ["files", "changes"];
    this.syncPanel(here, panel, body, enabled);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return div().id(`cb-panel-${id}`).size(28).flex_none()
        .flex().items_center().justify_center().rounded(8)
        .bg(on ? t.selected : t.chrome).text_color(on ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        .tooltip(label)
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click((_e, cx) => {
          cx.stop_propagation();
          if (on) run("layout.hide", { id: "panel" });
          else { run("layout.select", { stack: "panel-body", child: id }); run("layout.show", { id: "panel" }); }
        })
        .child(svg(icon).size(14));
    };

    // The space's tabs, the way the default bar draws them: one pill per tab
    // with the program's tile, its live name and its state, close on the active
    // one, then the new-tab menu. The strip scrolls sideways and keeps the
    // active pill in view.
    const shownTabs = here?.tabs ?? [];
    const active = shownTabs.findIndex((c) => c.active);
    if (active >= 0 && (shownTabs[active].id !== this.activeTab || active !== this.activeIndex)) {
      this.activeTab = shownTabs[active].id;
      this.activeIndex = active;
      this.scroll.scroll_to_item(active);
    }
    const stop = (_e, cx) => cx.stop_propagation();
    const tabPill = (c, i) => {
      const lead = panes().find((p) => p.tab === c.id && p.program?.agent) ?? panes().find((p) => p.tab === c.id);
      const program = lead?.program;
      const name = tabLabel(c, lead);
      return h_flex()
        .id(`cb-tab-${c.id}`)
        .h(28)
        .px(9)
        .gap(7)
        .rounded(8)
        .items_center()
        .flex_none()
        .text_size(12)
        .border(1)
        .border_color(c.active ? t.border : "#00000000")
        .bg(c.active ? t.raised : t.chrome)
        .text_color(c.active ? t.foreground : t.muted)
        .hover((s) => s.bg(t.hover).text_color(t.foreground))
        // A rename or status dot on this or an earlier tab can push the active one out.
        .when(i <= active, (el) => el.on_size_change((_size, cx) => { this.scroll.scroll_to_item(active); cx.notify(); }))
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          this.pressed = i;
          if (e.click_count === 2) run("tab.rename", { id: c.id });
        })
        .on_mouse_up("left", () => {
          const from = this.pressed;
          this.pressed = null;
          if (from !== null && from !== i && shownTabs[from]) run("tab.move", { id: shownTabs[from].id, index: here.tabs.findIndex((x) => x.id === c.id) + 1 });
          else run("tab.select", { id: c.id });
        })
        .on_mouse_down("right", (_e, cx) => {
          cx.stop_propagation();
          openOverlay({ mod: "menu", kind: "popup", width: 200, props: { tab: "tab", target: { id: c.id, space: here.id } } });
        })
        .when(Boolean(program?.icon), (el) => el.child(program.tint ? svg(program.icon).size(13).text_color(t.muted) : image(program.icon).size(13)))
        .child(div().max_w(170).truncate().child(c.zoomed ? `${name} Z` : name))
        .when(c.status === "working", (el) => el.child(svg("mods/workspace-chrome/spinner.svg").size(12).flex_none().text_color(t.working).spin(900)))
        .when(c.status === "blocked" || c.status === "done", (el) => el.child(div().size(6).rounded(3).bg(t[c.status])))
        .when(c.active, (el) =>
          el.child(
            div()
              .id(`cb-close-${c.id}`)
              .text_color(t.dim)
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                closeTab(c, here);
              })
              .child(svg("mods/pane/close.svg").size(11)),
          ),
        );
    };

    return h_flex()
      .id("command-bar")
      .h(40)
      .w_full()
      .px(12)
      .gap(12)
      .items_center()
      .bg(t.chrome)
      .border_b(0.5)
      .border_color(wash(t.foreground, "1a"))
      .text_size(12)
      .on_mouse_up("left", () => { this.pressed = null; })

      // Where you are.
      .child(
        h_flex()
          .id("cb-identity")
          .gap(8)
          .items_center()
          .flex_none()
          .child(
            div()
              .size(20)
              .flex_none()
              .rounded(8)
              .bg(fill)
              .flex()
              .items_center()
              .justify_center()
              .border(1)
              .border_color(wash(t.foreground, "14"))
              .text_size(11)
              .font_bold()
              .text_color("#ffffff")
              .child(initial)
          )
          .child(div().max_w(180).truncate().font_medium().text_color(t.foreground).child(hereName ?? "Workspace"))
      )

      // The one way in: the same sheet Alt+F opens.
      .child(
        h_flex()
          .id("cb-search")
          .h(28)
          .w(280)
          .flex_none()
          .px(9)
          .gap(8)
          .items_center()
          .rounded(8)
          .bg(t.surface)
          .border(1)
          .border_color(t.border)
          .text_color(t.muted)
          .tooltip("Search spaces, agents, worktrees")
          .hover((s) => s.bg(t.hover).border_color(t.input).text_color(t.foreground))
          .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
          .on_click((_e, cx) => {
            cx.stop_propagation();
            run("mod.open", { name: "agents-list" });
          })
          .child(svg("mods/workspace-chrome/search.svg").size(13).flex_none().text_color(t.dim))
          .child(div().flex_1().truncate().child("Search spaces, agents, worktrees"))
          .child(keycap(t, "alt F"))
      )

      .child(
        h_flex()
          .id("cb-tabs")
          .flex_1()
          .min_w(0)
          .h_full()
          .items_center()
          .gap(3)
          .child(
            h_flex()
              .id("cb-tab-scroll")
              .flex_1()
              .min_w(0)
              .h_full()
              .items_center()
              .gap(3)
              .overflow_x_scrollbar()
              .track_scroll(this.scroll)
              .on_scroll_wheel((e) => this.wheel(e))
              .children(shownTabs.map(tabPill)),
          )
          .child(
            div()
              .id("cb-tab-new")
              .size(28)
              .flex_none()
              .flex()
              .items_center()
              .justify_center()
              .rounded(8)
              .text_color(t.dim)
              .hover((s) => s.bg(t.hover).text_color(t.foreground))
              .tooltip("New tab")
              .on_mouse_down("left", stop)
              .on_click((_e, cx) => {
                cx.stop_propagation();
                openOverlay({ mod: "new-menu", kind: "popup", width: 250, height: 512 });
              })
              .child(svg("mods/workspace-chrome/plus.svg").size(14)),
          ),
      )

      // Activity, its hairline and the actions read as one cluster: the line
      // stays, the air around it does not.
      .child(
        h_flex()
          .id("cb-right")
          .gap(6)
          .items_center()
          .flex_none()
          // One control toggles the sidebar, the same two states as Ctrl+Shift+B.
          .child(this.button("cb-sidebar",
            svg(`mods/command-bar/sidebar-${shown ? "wide" : "off"}.svg`).size(14),
            toggleSidebar,
            shown ? "Hide the sidebar" : "Show the sidebar"))
          // The panel controls moved here from the sidebar's terminal list:
          // they belong with the other view controls, and the bar is always
          // mounted even when the sidebar is hidden.
          .when(enabled.includes("files"), (el) => el.child(panelButton("files", "Files", "mods/files/file.svg")))
          .when(enabled.includes("changes"), (el) => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
      );
  }
}
