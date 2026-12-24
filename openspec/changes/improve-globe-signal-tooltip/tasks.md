# Tasks

## 1. Signal targeting
- [x] 1.1 Share projected picking between hover and click. Unit test the 12 px boundary, zoom levels, occlusion and nearest visible signal.
- [x] 1.2 Pause rotation while inspecting. Verify exit, Escape, drag, resize and zoom clear hover, restore rotation and preserve click selection without accidental drag clicks.

## 2. Tooltip
- [x] 2.1 Resolve the current cluster by key. Test count changes, reordering, expiry, missing values, mixed routes and removal of URL queries and fragments.
- [x] 2.2 Anchor the themed tooltip at the marker. Verify panel containment at all corners in both themes and confirm zoom controls remain usable.

## 3. Integration
- [x] 3.1 Exercise the V1 dashboard with local signals in a browser, including touch rotation and empty data. Run V1 lint, typecheck, tests, build and strict OpenSpec validation.

## 4. Mobile signals
- [x] 4.1 Add touch targeting and verify the 22 px boundary and occlusion in unit tests.
- [x] 4.2 Verify tap, switch, dismissal, drag, multi-touch and desktop hover in Chrome. Run V1 release checks.
