Receipt Dashboard — Mobile-Friendly Edition
TOY POD

This version is fully static and works completely offline — no server,
API, or internet connection required. Just open index.html in a browser.

What's new in this version
---------------------------
- Mobile-first redesign: top app bar + bottom tab bar navigation on phones,
  a slide-up filter sheet, and card-style records (no more sideways
  scrolling table) below 760px width.
- Dark mode toggle (sun/moon icon in the top bar / sidebar) that remembers
  your choice on this device.
- Quick date-range chips: All time / This month / Last month / This year,
  alongside the existing Month / From / To pickers.
- Sortable records (Newest, Oldest, Amount high→low, Amount low→high) with
  a "Load more" button instead of a hard 500-row cutoff.
- Export filtered records to a CSV file at any time.
- Interactive chart tooltips on the Monthly Trend chart (hover on desktop,
  tap-and-drag on mobile).
- Active-section highlighting in navigation as you scroll.
- Same data and behavior as before: search, party/receiver filters,
  full-data popups for Monthly Trend / Top Parties / Amount Sent To, and
  original Excel row highlight colors preserved in the Records list.

Current data included
----------------------
- Total records: 2,864
- Total amount: ₹165,202,214
- Unique parties: 529
- Unique receivers: 218
- Date range: 2024-12-06 to 2026-07-06

Files
-----
- index.html   Main dashboard page
- styles.css   UI styling (light + dark themes, responsive layout)
- data.js      Static embedded data from current Excel
- app.js       Dashboard logic, filters, charts, sorting, export
- data.csv     Original extracted CSV backup
- summary.json Summary backup

To update with new data in future, export the new Excel data again and
replace data.js / data.csv.
