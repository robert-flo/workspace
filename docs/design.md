---
version: alpha
name: Workspace
description: "A keyboard-driven Herdr window with quiet chrome, one command bar, and a focused terminal card."
colors:
  background: "#142620"
  foreground: "#dfede5"
  selection: "#2b5147"
  cursor: "#f0faf4"
  accent: "#8bcbb1"
  accent-foreground: "#142620"
  solid: "#8bcbb1"
  solid-foreground: "#142620"
typography:
  sans:
    fontFamily: Geist
    fontSize: 13px
  mono:
    fontFamily: JetBrains Mono
    fontSize: 15px
rounded:
  chip: 4px
  control: 8px
  card: 12px
---

## Overview

An Operate surface: the window is a place to work, not a showcase. Its chrome
is quiet and its information is dense but scannable. Expression is spent on
precise detail — one hairline, one accent, one status mark — never on
decoration.

## Colors

Every mod reads its colours from `theme()`, so the chrome follows the Omarchy
theme instead of carrying its own palette. The accent marks the pane with the
keyboard, the active row's spine and the working state; it is never used as a
surface fill. Space marks are the only saturated marks: a colour chip by default,
or a tile whose initials stay white on the solid colour, chosen in Settings.

## Typography

The UI font carries labels and rows; the mono face carries terminals and data.
Control labels and counts stay in the UI font's small scale, which is recorded
in `RECIPE.md`. Weight, not size, separates an active row from the rest.

## Layout

One command bar carries the place and its folder tabs; the sidebar's top row
holds the mark, the way into the find sheet and the control that hides the
sidebar; the work area frames the active tab as a card. The sidebar drags the
window, but its rows and buttons stop the press so a click stays a click.

## Elevation & Depth

A half-pixel, low-alpha hairline and a soft shadow are the whole depth language.
Focus is carried by the pane border alone; unfocused panes keep their text at
full strength. Hairlines are washed from the foreground so they stay quiet on
every surface.

## Shapes

Corners follow the `rounded` roles: chips, then controls and rows, then cards.
The sidebar keeps its older, subtler corners; do not round it to match the
cards. Icons are Herdr's own set, drawn and never font glyphs, copied whole from the
app so a refresh after a Herdr update is one copy.

## Do's and Don'ts

- Do keep every count in the same pill. Fill the focused agent row in both list
  styles and in the find sheet; let the active space keep only its spine and
  heavier name. The sheet opens with its first highlight on the current place.
  Child rows use one `↳` glyph for depth in both views, never hairline gutters.
- Do keep the sidebar's two states — shown at its remembered width, or hidden —
  reachable from one control and from the same key.
- Don't add floating tabs, a second accent, or looping motion beyond the slow
  breath of a `Needs you` chip.
