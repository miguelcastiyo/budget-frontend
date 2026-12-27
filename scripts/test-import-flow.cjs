// Import & export: reading a CSV, matching its columns, the questions a file raises, the check's words,
// past imports with Undo, and export ranges. These are the pure rules the Settings > Import & export page shows.
const assert = require("node:assert/strict")
require("./ts-loader.cjs")
const flow = require("../app/settings/data/_lib/import-export.ts")
const { parseCsvMoneyCents, planCsvImport } = require("../lib/domain/financial/csv.ts")

// Reading: quoted commas and line breaks stay in one cell; a byte-order mark and blank lines are dropped.
const parsed = flow.parseCsvText('﻿Posting Date,Description,Amount,Category,Memo\n11/28,"Trader Joe\'s, #552",64.18,Groceries,"two\nlines"\n\n11/29,Shell,40.00,Gas,\n')
assert.deepEqual(parsed.headers, ["Posting Date", "Description", "Amount", "Category", "Memo"])
assert.equal(parsed.rows.length, 2)
assert.equal(parsed.rows[0].Description, "Trader Joe's, #552")
assert.equal(parsed.rows[0].Memo, "two\nlines")
// The export's formula guard comes off again: ' before a leading = + - or @, and nothing else.
assert.deepEqual(flow.parseCsvText("expense,notes\n'=SUM(A1),'-note\n'quoted,it's\n").rows, [{ expense: "=SUM(A1)", notes: "-note" }, { expense: "'quoted", notes: "it's" }])

// A quotation mark inside an unquoted cell is text, and the rows after it stay rows.
assert.deepEqual(flow.parseCsvText('date,expense,amount\n1/1,12" PIZZA,5\n1/2,Shell,40\n').rows, [{ date: "1/1", expense: '12" PIZZA', amount: "5" }, { date: "1/2", expense: "Shell", amount: "40" }])
assert.deepEqual(flow.parseCsvText('expense\n"12"" PIZZA"\n').rows, [{ expense: '12" PIZZA' }])
// Line breaks: any kind, also mixed in one file.
assert.deepEqual(flow.parseCsvText('a,b\r\n1,2\n3,4\r5,"6\r\n7"').rows, [{ a: "1", b: "2" }, { a: "3", b: "4" }, { a: "5", b: "6\n7" }])
// Columns: unnamed ones are dropped, short rows are filled, a repeated name gets a number.
assert.deepEqual(flow.parseCsvText("date,,amount\n1/1,x\n , , \n"), { headers: ["date", "amount"], rows: [{ date: "1/1", amount: "" }] })
assert.deepEqual(flow.parseCsvText("Amount,Amount (2),Amount\n1,2,3\n"), { headers: ["Amount", "Amount (2)", "Amount (3)"], rows: [{ Amount: "1", "Amount (2)": "2", "Amount (3)": "3" }] })
assert.deepEqual(flow.parseCsvText(""), { headers: [], rows: [] })
assert.deepEqual(flow.parseCsvText("expense\n"), { headers: ["expense"], rows: [] })
// The separator is never guessed: files that use ";" often write 12,50 for 12.50.
assert.deepEqual(flow.parseCsvText("date;amount\n1/1;12,50\n").headers, ["date;amount"])
// Quotes that don't add up are refused, naming the line in the file (blank lines and line breaks in cells count).
const refusesLine = (text, line) => assert.throws(() => flow.parseCsvText(text), (error) => error instanceof flow.CsvFormatError && error.message.startsWith(`Line ${line} has a quotation mark`))
refusesLine('date,expense\n1/1,"Shell\n1/2,Rent\n', 2)
refusesLine('date,expense\r\n\r\n1/1,"two\r\nlines"\r\n1/2,"Shell" gas\r\n1/3,"Rent"\r\n', 5)

// Matching: bank names, and a Category column read by what it holds.
const bank = flow.suggestMapping(parsed)
assert.deepEqual(bank.mapping, { date: "Posting Date", expense: "Description", amount: "Amount", notes: "Memo", tag: "Category" }, "labels in Category become tags")
assert.equal(bank.categoryMode, "default", "no budget group in the file")
const exported = flow.parseCsvText("date,expense,amount,category,is_split,tag,card,context,created_at,updated_at,notes,split_total,split_settle,split_paid_back,split_paid_back_on\n2026-01-01,Rent,10.00,needs,false,Home,Chase,,,,,,,,\n2026-01-02,Movie,12.00,wants,false,Fun,,,,,,,,,\n")
const roundTrip = flow.suggestMapping(exported)
assert.equal(roundTrip.mapping.category, "category", "Needs/Wants/Savings values are the budget group")
assert.equal(roundTrip.categoryMode, "exact_column")
assert.equal(roundTrip.mapping.tag, "tag")
assert.equal(roundTrip.mapping.is_split, "is_split")
assert.equal(roundTrip.mapping.split_total, "split_total")
assert.equal(roundTrip.mapping.split_paid_back_on, "split_paid_back_on")
assert.equal(roundTrip.mapping.card, "card")
const labelled = flow.suggestMapping(flow.parseCsvText("date,expense,amount,category,tag\n2026-01-01,Rent,10,Home,Shared\n"))
assert.equal(labelled.mapping.category, "category", "with a Tag column, Category labels get sorted into groups")
assert.equal(labelled.categoryMode, "value_map")
assert.deepEqual(flow.missingRequired({ date: "a", expense: "b" }), ["Amount", "Tag"])
assert.equal(flow.hasDuplicateColumn({ date: "a", amount: "a" }), true)
assert.equal(flow.hasDuplicateColumn({ date: "a", amount: "b" }), false)

// Questions
assert.deepEqual(flow.yearlessDates(parsed.rows, "Posting Date"), { count: 2, example: "11/28" })
assert.deepEqual(flow.yearlessDates(exported.rows, "date"), { count: 0, example: null })
assert.equal(flow.guessCategory("Dining out"), "wants")
assert.equal(flow.guessCategory("Investments"), "savings")
assert.equal(flow.guessCategory("Rent"), "needs", "Needs when nothing hints otherwise")
const tagMap = flow.defaultTagValueMap(parsed.rows, "Category", [{ id: "t1", name: "groceries", icon_key: null }])
assert.deepEqual(tagMap, { Groceries: { mode: "existing", tag_id: "t1" }, Gas: { mode: "new", name: "Gas" } })
assert.equal(flow.tagMatchLine(tagMap), "1 matches a tag you have; 1 is new.")
assert.equal(flow.tagMatchLine({ a: { mode: "existing", tag_id: "x" }, b: { mode: "existing", tag_id: "y" } }), "All 2 match tags you have.")
assert.equal(flow.categoryMapLine({ Groceries: "needs", Gas: "needs", Fun: "wants" }), "Needs: Groceries, Gas · Wants: Fun")
assert.equal(flow.resolveImportCategory("default", "anything", {}, "wants"), "wants")
assert.equal(flow.resolveImportCategory("value_map", "Fun", { Fun: "wants" }, "needs"), "wants")
assert.equal(flow.resolveImportCategory("exact_column", "savings", {}, "needs"), "savings")

// Rows: one card for every row when the file has none; the year applies to dates without one.
const choices = { mapping: bank.mapping, categoryMode: "default", categoryValueMap: {}, defaultCategory: "wants", cardForAll: "Chase" }
const rows = flow.csvRows(parsed, choices)
assert.equal(rows[0].row, 2, "rows count from the header line")
assert.equal(rows[0].card, "Chase")
assert.equal(rows[0].externalCategory, "wants")
assert.equal(rows[0].notes, "two\nlines")
assert.equal(flow.csvRows(exported, { ...choices, mapping: roundTrip.mapping, categoryMode: "exact_column" })[0].card, "Chase", "the file's own card wins")
const preview = flow.firstRowPreview(rows[0], 2026)
assert.equal(preview.expense, "Trader Joe's, #552")
assert.equal(preview.meta, "Nov 28 · Groceries · Chase")
assert.equal(preview.amount, "$64.18")
assert.equal(preview.problem, null)
const tbd = flow.firstRowPreview({ ...rows[0], amount: "TBD" }, 2026)
assert.equal(tbd.amount, null)
assert.equal(tbd.problem, "The amount “TBD” isn’t a number.")

// Amounts: commas group thousands. "12,50" is refused, never read as 1250.
for (const [text, cents] of [["12.50", 1250], ["1,250", 125000], [" $1,250.00 ", 125000], ["1,234,567.8", 123456780], ["-1,250.00", -125000]]) assert.equal(parseCsvMoneyCents(text), cents, text)
for (const text of ["12,50", "$12,50", "12,5", "1,250,00", "1.250,00", "1,2500", "12,", "1,25.00"]) assert.throws(() => parseCsvMoneyCents(text), /VALIDATION_FAILED/, text)
{
  const comma = { row: 2, date: "2026-01-02", expense: "Cafe", amount: "12,50", externalCategory: "wants", tag: "Fun" }
  const plan = planCsvImport([comma, { ...comma, row: 3, amount: "1,250.00" }, { ...comma, row: 4, amount: "10", splitTotal: "20,50" }], [], { year: 2026, userId: "u", batchId: "b" })
  assert.deepEqual(plan.accepted.map((item) => item.amountCents), [125000])
  assert.deepEqual(plan.errors.map((error) => [error.row, error.field]), [[2, "amount"], [4, "split_total"]])
  assert.equal(flow.problemLine(plan.errors[0], comma), "Row 2, “Cafe”: the amount “12,50” needs a period for cents, like 12.50.")
  assert.equal(flow.firstRowPreview(comma, 2026).problem, "The amount “12,50” needs a period for cents, like 12.50.")
}

// The check
const plan = planCsvImport([...rows, { ...rows[1], row: 4, expense: "Venmo Kato", amount: "TBD" }, { ...rows[1], row: 5, amount: "" }], [], { year: 2026, userId: "u", batchId: "b", tagValueMap: tagMap, tags: [{ id: "t1", name: "groceries" }] })
const summary = flow.checkSummary(plan)
assert.equal(summary.count, 2)
assert.equal(summary.totalCents, 10418)
assert.deepEqual(summary.groups.map((group) => [group.label, group.count, group.cents]), [["Needs", 0, 0], ["Wants", 2, 10418], ["Savings", 0, 0]])
assert.deepEqual(summary.newTags, ["Gas"])
assert.equal(summary.problems, 1)
assert.equal(summary.blankAmounts, 1)
assert.equal(flow.checkLine(summary), "transactions will be added · $104.18 · Nov 28 to Nov 29, 2026")
assert.equal(flow.checkLine({ ...summary, count: 1, firstDate: "2025-12-30", lastDate: "2026-01-02" }), "transaction will be added · $104.18 · Dec 30, 2025 to Jan 2, 2026")
assert.equal(flow.problemLine(plan.errors[0], { ...rows[1], row: 4, expense: "Venmo Kato", amount: "TBD" }), "Row 4, “Venmo Kato”: the amount “TBD” isn’t a number.")
assert.equal(flow.problemLine({ row: 9, field: "date", message: "must be a valid date" }, { row: 9, date: "soon", expense: "", amount: "1" }), "Row 9: the date “soon” can’t be read.")
assert.equal(flow.problemLine({ row: 3, field: "category", message: "x" }, { row: 3, date: "", expense: "A", amount: "1", externalCategory: undefined }), "Row 3, “A”: “this label” needs Needs, Wants or Savings.")

// Steps
assert.equal(flow.importStepIndex("columns"), 1)
assert.equal(flow.importStepIndex("check"), 3)
assert.equal(flow.previousImportStep("check"), "questions")
assert.equal(flow.previousImportStep("columns"), null)

// Past imports and Undo
const run = (extra = {}) => ({ id: "run-1", type: "import", status: "completed", created_at: "2026-12-03T10:00:00Z", source_filename: "chase-november.csv", date_from: null, date_to: null, total_rows: 415, valid_rows: 412, imported_rows: 412, duplicate_rows: 3, invalid_rows: 0, skipped_rows: 0, skipped_blank_amount_rows: 0, error_summary: null, rollback_available: true, rolled_back_at: null, rolled_back_rows: 0, rollback_unavailable_reason: null, ...extra })
assert.equal(flow.undoState(run()), "available")
assert.equal(flow.undoState(run({ rollback_available: false, lineage_repair_status: "repairable_automatically" })), "repair_first")
assert.equal(flow.undoState(run({ rollback_available: false, rollback_unavailable_reason: "pre_rollback_feature", lineage_repair_status: "source_file_required" })), "too_old")
assert.equal(flow.undoState(run({ rollback_available: false, rolled_back_at: "2026-12-05T10:00:00Z", rolled_back_rows: 412 })), "undone")
assert.equal(flow.undoState(run({ type: "export" })), "none")
const year = new Date().getFullYear()
const dec3 = year === 2026 ? "Dec 3" : "Dec 3, 2026"
assert.equal(flow.runTitle(run()), "chase-november.csv")
assert.equal(flow.runLine(run()), `${dec3} · 412 added · 3 duplicates skipped`)
assert.equal(flow.runLine(run({ duplicate_rows: 0, invalid_rows: 1, skipped_rows: 2 })), `${dec3} · 412 added · 3 left out`)
assert.equal(flow.runLine(run({ status: "failed" })), `${dec3} · didn’t finish`)
assert.equal(flow.runLine(run({ created_at: "" })), "412 added · 3 duplicates skipped", "runs saved before dates were kept")
assert.equal(flow.runLine(run({ created_at: "", rollback_available: false, is_rolled_back: true })), "undone")
assert.match(flow.runLine(run({ rollback_available: false, rolled_back_at: "2026-12-05T10:00:00Z", rolled_back_rows: 412 })), /· undone Dec 5(, 2026)? · 412 removed$/)
assert.equal(flow.runTitle(run({ type: "export", source_filename: null })), "Exported all time")
assert.equal(flow.runTitle(run({ type: "export", date_from: "2026-01-01", date_to: "2026-03-03" })), "Exported Jan 1, 2026 to Mar 3, 2026")
assert.equal(flow.importRunIdFromDataRun(run({ id: "import_42" })), "42")
assert.equal(flow.importRunIdFromDataRun(run({ id: "batch-uuid" })), "batch-uuid")

// Export ranges
assert.deepEqual(flow.exportFilters("all", "", "", "2026-12-14"), { filters: {} })
assert.deepEqual(flow.exportFilters("year", "", "", "2026-12-14"), { filters: { date_from: "2026-01-01", date_to: "2026-12-14" } })
assert.deepEqual(flow.exportFilters("custom", "2026-02-01", "", "2026-12-14"), { error: "Pick both dates." })
assert.deepEqual(flow.exportFilters("custom", "2026-03-01", "2026-02-01", "2026-12-14"), { error: "The first date needs to be on or before the second." })
assert.deepEqual(flow.exportFilters("custom", "2026-02-01", "2026-03-01", "2026-12-14"), { filters: { date_from: "2026-02-01", date_to: "2026-03-01" } })
assert.equal(flow.exportFileName({}), "transactions.csv")
assert.equal(flow.exportFileName({ date_from: "2026-01-01", date_to: "2026-12-14" }), "transactions-2026-01-01-to-2026-12-14.csv")

// Duplicates: a transaction already here holds tag and card IDs, a file row their names. They still match,
// so importing your own export (or a statement CSV with the same purchase) skips it.
{
  const here = { id: "t1", userId: "u", date: "2026-11-02", expense: "Ramen", amountCents: 1850, category: "wants", isSplit: false, notes: null, source: "manual", recurringExpenseId: null, importFingerprint: null, tagId: "tag_dining", contextId: null, cardId: "card_chase", isDeleted: false, createdSequence: 1 }
  const taxonomy = { tags: [{ id: "tag_dining", name: "Dining" }], cards: [{ id: "card_chase", name: "Chase" }] }
  const row = { row: 2, date: "2026-11-02", expense: "ramen ", amount: "18.50", externalCategory: "wants", tag: "dining", card: "CHASE", context: "", notes: "" }
  const again = planCsvImport([row], [here], { year: 2026, userId: "u", batchId: "b", ...taxonomy })
  assert.deepEqual([again.accepted.length, again.duplicates.length], [0, 1], "same purchase, tag and card by name: a duplicate")
  const mapped = planCsvImport([{ ...row, tag: "Restaurants" }], [here], { year: 2026, userId: "u", batchId: "b", ...taxonomy, tagValueMap: { Restaurants: { mode: "existing", tag_id: "tag_dining" } } })
  assert.equal(mapped.duplicates.length, 1, "a label mapped to the same tag is a duplicate too")
  const otherCard = planCsvImport([{ ...row, card: "Amex" }], [here], { year: 2026, userId: "u", batchId: "b", ...taxonomy })
  assert.equal(otherCard.accepted.length, 1, "a different card is a different purchase")
}

// Distinct labels stay distinct, even when punctuation or non-Latin text used to produce the same key.
{
  const row = { row: 2, date: "2026-11-02", expense: "Ramen", amount: "18.50", externalCategory: "wants" }
  const options = { year: 2026, userId: "u", batchId: "b" }
  const labels = planCsvImport([
    { ...row, tag: "Food & Drink", card: "現金", context: "A/B" },
    { ...row, row: 3, amount: "19.50", tag: "Food / Drink", card: "銀行", context: "A+B" },
    { ...row, row: 4, amount: "20.50", tag: " FOOD & DRINK ", card: " 現金 ", context: "a/b" },
  ], [], options)
  assert.deepEqual(labels.newTags, ["Food & Drink", "Food / Drink"])
  assert.deepEqual(labels.newCards, ["現金", "銀行"])
  assert.deepEqual(labels.newContexts, ["A/B", "A+B"])
  for (const key of ["tagId", "cardId", "contextId"]) {
    assert.notEqual(labels.accepted[0][key], labels.accepted[1][key])
    assert.equal(labels.accepted[0][key], labels.accepted[2][key])
  }

  const stored = { ...labels.accepted[0], tagId: null, cardId: null }
  const skipped = planCsvImport([
    { ...row, context: "Only on duplicate" },
    { ...row, row: 3, tag: "Invalid tag", card: "Invalid card", context: "Invalid context", splitTotal: "4.00" },
  ], [{ ...stored, importFingerprint: null }], options)
  assert.equal(skipped.duplicates.length, 1)
  assert.equal(skipped.errors.length, 1)
  assert.deepEqual(skipped.taxonomyCreates, [])
  const missingDescription = planCsvImport([{ ...row, expense: " " }], [], options)
  assert.equal(flow.problemLine(missingDescription.errors[0], { ...row, expense: " " }), "Row 2: the description is required.")

  const [original] = planCsvImport([row], [], options).accepted
  const reimport = planCsvImport([row, { ...row, row: 3 }], [{ ...original, isDeleted: true }], options)
  assert.equal(reimport.accepted.length, 1, "a deleted transaction does not block reimport")
  assert.equal(reimport.duplicates.length, 1, "duplicates within the same file are still skipped")

  const mapped = planCsvImport([{ ...row, tag: " Dining " }], [], {
    ...options, tags: [{ id: "mapped", name: "Restaurants" }],
    tagValueMap: { Dining: { mode: "existing", tag_id: "mapped" } },
  })
  assert.equal(mapped.accepted[0].tagId, "mapped")
  assert.deepEqual(mapped.taxonomyCreates, [])
}

console.log("import flow ok")
