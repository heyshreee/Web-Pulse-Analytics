# Spec Delta

## Purpose
Let V1 dashboard users inspect a visible live signal without opening a separate view.

## ADDED Requirements

### Requirement: Hover a visible signal
The dashboard SHALL show the nearest visible signal within 12 CSS pixels of the pointer and pause automatic rotation while inspected.

#### Scenario: Nearby signals
- **WHEN** two visible signals fall within range
- **THEN** only the closer signal shows a tooltip without a click

#### Scenario: Hidden signal
- **WHEN** the pointer aligns only with a signal hidden behind the globe
- **THEN** no tooltip appears

### Requirement: Read current details
The tooltip SHALL stay inside the panel and show location and signal count, with route and device only when known and unambiguous.

#### Scenario: Cluster near an edge
- **WHEN** a cluster with multiple routes is near a panel corner
- **THEN** the tooltip stays fully visible and omits the ambiguous route

#### Scenario: Live update
- **WHEN** the hovered cluster changes count or expires
- **THEN** the count updates or the tooltip closes if the cluster disappears

### Requirement: Preserve interaction
The dashboard SHALL dismiss the tooltip on pointer exit, Escape, drag or zoom and restore normal rotation behavior.

#### Scenario: Select or rotate
- **WHEN** a user clicks a hovered signal or drags the globe
- **THEN** a click selects that signal and dragging rotates without selecting a signal
