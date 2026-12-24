# Spec Delta

## Purpose

Keep the globe visible below both V1 authentication forms independently of form height.

## ADDED Requirements

### Requirement: Visible mobile horizon
Login and registration SHALL reserve an unobstructed globe area between the form and footer below 768 CSS pixels in width.

#### Scenario: Mobile forms
- **WHEN** a visitor opens either page at 390 by 844
- **THEN** the globe has at least 120 CSS pixels of space clear of the form and footer, with its horizon visible before scrolling

#### Scenario: Short screens and growing content
- **WHEN** the form and footer cannot fit on the screen together
- **THEN** the document scrolls vertically and preserves the globe area without horizontal overflow or blocked controls

#### Scenario: Desktop
- **WHEN** the viewport is at least 768 CSS pixels wide
- **THEN** the existing fixed background globe and form layout are retained
