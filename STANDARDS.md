# Standards this page follows

Two authorities, and a rule for when they disagree.

| Text | Authority | Version |
| --- | --- | --- |
| Hindi | Bharti Braille, as published by NIEPVD / the Braille Council of India | current edition (NIEPVD, 4 January 2026) |
| English | Unified English Braille (UEB), International Council on English Braille | current edition (ICEB) |

**liblouis 3.40.0** is our engine and our build. For English it is also the test oracle: our
output is compared against `en-ueb-g1.ctb` and `en-ueb-g2.ctb` on every regression run. For
Hindi it is a cross-check only. Where a liblouis cell disagrees with the Indian standard,
**the Indian standard wins and our side changes.**

## Hindi punctuation is positional

Every mark in the Indian table exists twice: a form for a mark that follows a word, with no
dot 4, and a form for a mark that stands alone, with dot 4 in front. We use the form the
position asks for, which is what `hi-in-g1.utb` does.

| After a word | Stands alone (after a space, or the whole text) |
| --- | --- |
| `है?` ⠓⠌⠦ — `?` = ⠦ (236) | `क ?` ⠅⠀⠈⠦ — `?` = ⠈⠦ (4 236) |
| `कहा!` ⠅⠓⠜⠖ — `!` = ⠖ (235) | `!` = ⠈⠖ (4 235) |
| `है;` ⠓⠌⠆ — `;` = ⠆ (23) | `;` = ⠈⠆ (4 23) |
| `पूछा:` ⠏⠳⠡⠜⠒ — `:` = ⠒ (25) | `:` = ⠈⠒ (4 25) |
| `डॉ. मोहन` ⠫⠭⠲⠀⠍⠕⠓⠝ — `.` = ⠲ (256) | `.` = ⠈⠲ (4 256) |
| `क)` ⠅⠶ — `)` = ⠶ (2356) | `क )` ⠅⠀⠈⠶ — `)` = ⠈⠶ (4 2356) |

An opening mark takes the no-dot-4 form when something follows it on the same word:
`(क)` ⠶⠅⠶, `[क]` ⠠⠶⠅⠶⠄, `{क}` ⠰⠶⠅⠶⠆. With a space after it, it takes dot 4:
`( क )` ⠈⠶⠀⠅⠀⠈⠶.

A period between digits stays the decimal point: `3.14` ⠼⠉⠨⠁⠙.

Quotes open and close with different cells, in both scripts, so a reader can hear where a
quotation begins: Hindi `"क"` ⠦⠅⠴, English `"a"` ⠦⠁⠴.

## Hindi numbers

The number sign is set once for a run and not repeated across a decimal point, a thousands
comma, a colon or a slash: `12:30` ⠼⠁⠃⠒⠉⠚, `10/12/2026` ⠼⠁⠚⠌⠁⠃⠌⠃⠚⠃⠋,
`1,00,000` ⠼⠁⠂⠚⠚⠂⠚⠚⠚, `3.14` ⠼⠉⠨⠁⠙.

Digits carry no script of their own: in a Hindi sentence they take the Indian table, so
`50% छूट` gives the Indian percent sign ⠈⠒⠏, not the English ⠨⠴.

## Where we follow NIEPVD over liblouis

| Case | NIEPVD (what we do) | liblouis `hi-in-g1.utb` | Note |
| --- | --- | --- | --- |
| An independent vowel after a consonant | takes a dot 1 first: `कअ` = ⠅⠁⠁ | ⠅⠁ | The separator is in the Indian teaching, not in the table. |
| Rupee `₹` | no cell in either table; the page writes it as रु. in Hindi and Rs. in English | no cell (liblouis prints an escape) | A number, never an invented cell. |
| Backslash `\` | no cell in the Indian table either | dropped | We count it and warn instead of dropping it silently. |
| `ॲ ॵ ॳ ॴ ॶ ॷ` | no cell in the table liblouis carries | dropped | We warn rather than invent or transliterate. |
| `ॠ` ⠠⠗ (6 1235), `ॡ` ⠠⠇ (6 123) | from the Indian table | same | Translated, not dropped. |
| Symbols `× ÷ © ® ™ § ¶ • ′ ″ ·` | Indian cells, e.g. `×` ⠡ (16), `÷` ⠈⠌ (4 34) | same | Emitted, not dropped. |

Nothing else differs: on a 600-word Hindi corpus our cells are identical to
`hi-in-g1.utb`.

## English: UEB, matched to the table

- `°` ⠘⠙ (45 245), `…` ⠲⠲⠲ (256 256 256), `\` ⠸⠡ (456 16).
- The numeric indicator is repeated after a sign of operation, as the table does:
  `3×4÷5` ⠼⠉⠐⠦⠼⠙⠐⠌⠼⠑. It is not repeated across a decimal point, a thousands comma, a
  colon or a slash.
- Quotes open and close: `"a"` ⠦⠁⠴.
- In running text our English matches `en-ueb-g1.ctb` for every printable ASCII character and
  for the symbols above.

## UEB contextual rules not implemented

A letter sign (⠰) is required before `! , ; : ?` when the mark sits between two letters
(`a,a` → `a ⠰⠂ a`), because those cells are also Grade 2 groupsigns (`⠂` ea, `⠆` bb,
`⠒` cc, `⠢` en). liblouis applies this; we do not yet, so our English differs from UEB
inside a word. The page is waiting on a decision before changing it.

## How the tables are tested

- 42 cases compared cell for cell against native liblouis 3.40.0 (`hi-in-g1.utb`,
  `en-ueb-g1.ctb`) on every run: the positional marks, quotes, brackets, numbers, symbols,
  conjuncts, matras, nukta, danda, anusvara and the mixed Hindi-English line.
- 600-word Hindi corpus: identical to native liblouis 3.40.0.
- English Grade 1 and Grade 2 vectors, and 25 paragraphs of *Alice in Wonderland* through
  the in-page Grade 2 engine: identical to native liblouis 3.40.0.
