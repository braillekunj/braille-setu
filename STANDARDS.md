# Standards this page follows

Two authorities, and a rule for when they disagree.

| Text | Authority | Version |
| --- | --- | --- |
| Hindi | Bharati Braille, as published by NIEPVD / the Braille Council of India | current edition (NIEPVD, 4 January 2026) |
| English | Unified English Braille (UEB), International Council on English Braille | current edition (ICEB) |

**liblouis 3.40.0** is our engine and our build. For English it is also the test oracle: every
run compares our output against `en-ueb-g1.ctb` and `en-ueb-g2.ctb`. For Hindi, `hi-in-g1.utb`
(maintained under the Braille Council of India) is the machine-readable form of the Indian
table, and a cross-check. Where a liblouis cell disagrees with the Indian standard, **the
Indian standard wins and our side changes.**

Every difference found in the sweep below got one of three verdicts: **fixed** (we were
wrong), **different** (liblouis is wrong, or the table cannot express the rule; recorded with
the reason), or **not applicable** (the rule needs something a plain-text translator does not
have).

## English, rule by rule

| UEB rule | What the page does | Verdict |
| --- | --- | --- |
| 1.1–1.2 Capitals | one capital letter takes ⠠; a word of two or more capitals takes ⠠⠠ | agrees |
| 1.3 Capitalised passage | we mark each capitalised word with ⠠⠠ and use no passage indicator or terminator | **different** — a passage indicator spans lines, and this page translates line by line; a terminator we placed ourselves could land in the wrong place after re-wrapping |
| 2.1(b) Ellipsis | `…` and `...` → ⠲⠲⠲ | fixed (was ⠄⠄⠄) |
| 2.2(a) Dashes | hyphen ⠤, en and em dash ⠠⠤, double hyphen ⠤⠤ | agrees |
| 2.2(c) Brackets | `( )` ⠐⠣ ⠐⠜, `[ ]` ⠨⠣ ⠨⠜, `{ }` ⠸⠣ ⠸⠜ | agrees |
| 2.3 Quotation marks | opening ⠦, closing ⠴; the plain form ⠠⠶ when the mark touches a word on both sides or on neither | fixed (both ends used to be ⠠⠶) |
| 2.5 Slash | ⠸⠌; a slash between digits keeps the number open | agrees |
| 3 Contractions | none in Grade 1 by definition; Grade 2 goes through liblouis | agrees |
| 4 Emphasis and typeform | no indicators are produced | **not applicable** — the page takes plain text and has no way to carry bold, italic, underline or a heading level, so there is nothing to mark |
| 5.2 Grade 1 symbol indicator | between two letters, `, ; : ? !` take ⠰ (`a,a` → ⠁⠰⠂⠁, `a!a` → ⠁⠰⠖⠁, `a;b` → ⠁⠰⠆⠃); a letter after a number takes ⠰ only when it could be read as a digit, that is a–j (`1a` → ⠼⠁⠰⠁, `1x` → ⠼⠁⠭); a question mark standing alone takes ⠰ (`?` → ⠰⠦) | fixed |
| 5.2 letters standing alone | Grade 1 puts no sign before a lone letter (`b` → ⠃): with no contractions in the table there is nothing for it to be misread as. Grade 2 does, through liblouis (`b` → ⠰⠃) | **different by design** — the sign belongs to the grade, not to the page |
| 5.7 Initials and letters before a dash | Grade 2: `J.` → ⠰⠠⠚⠲, `d-` → ⠰⠙⠤. Grade 1: ⠠⠚⠲ and ⠙⠤ | **different by design**, same reason |
| 6.1 Numeric indicator | once per run; not repeated across `.` `,`; repeated after `×` `÷` `-` `^`; a leading decimal point still opens a number (`.5` → ⠼⠲⠑) | fixed |
| 6.7 Clock time, dates | `1:30` → ⠼⠁⠒⠼⠉⠚, `10/12/2026` → ⠼⠁⠚⠸⠌⠼⠁⠃⠸⠌⠼⠃⠚⠃⠋ | agrees |
| 7.1 Punctuation standing alone | lone `?` takes ⠰ in Grade 1; the rest of the marks take their plain cells; Grade 2 adds the sign wherever the mark is also a groupsign | agrees with the grade 1 table |
| 8 Line breaks | the .brf wraps at the cells per line the reader sets, between words; a word longer than the line is split at the cell edge; nothing is hyphenated | **different** — no contraction-aware line rules apply in Grade 1, and we never invent a hyphen |
| 9 Web and email addresses | translated literally (`https://example.com` → ⠓⠞⠞⠏⠎⠒⠸⠌⠸⠌…) | **not applicable** — UEB has no separate rule; the page does not guess at addresses |
| 10 Foreign language | one script at a time; a line is split by script and each run goes to its own table | **not applicable** — there is no language indicator to set, because the reader chooses the language of the page |
| Grade 2 | everything above as `en-ueb-g2.ctb` implements it, including contractions, shortforms, wordsigns and the letter signs of 5.2 and 5.7 | agrees by construction |

Symbols: `°` ⠘⠙ (45 245), `…` ⠲⠲⠲, `\` ⠸⠡ (456 16), and the currency, maths, arrow and
accented-letter cells the table carries (£ € ¥ ± µ ¼ ½ ¾ ≤ ≥ ≠ ∞ √ ∑ → ← ↑ ↓ ✓ é ü ñ ç ß …)
are all emitted now instead of being dropped. One quirk we keep: a quotation mark touching a
word on both sides (`a"b`) takes the plain ⠠⠶, as the table does.

## Hindi, rule by rule

| Rule | What the page does |
| --- | --- |
| Consonants and their cells | the NIEPVD values; a 600-word corpus is identical to `hi-in-g1.utb` |
| Nukta | dot 5 before the letter; `ड़` `ढ़` are their own letters (⠻, ⠐⠻) |
| Halant | dot 4 before the letter (`क्` → ⠈⠅) |
| Conjuncts | `क्ष` ⠟, `ज्ञ` ⠱, `त्र` ⠈⠞⠗, and any other consonant cluster as halant + letter |
| Independent vowel after a consonant | takes a dot 1 first (`कअ` → ⠅⠁⠁) — **NIEPVD, not liblouis**, which writes ⠅⠁ |
| Matras | the dependent signs; `ँ` ⠄, `ं` ⠰, `ः` ⠠, `ऽ` ⠂, `ॐ` ⠐⠳ |
| Digits | Devanagari and ASCII digits both take the number sign ⠼ once per run; no repeat across `.` `,` `:` `/` `-` `^` `*` |
| Punctuation | positional: no dot 4 when the mark is in contact with a word, dot 4 when it stands alone; a period between digits stays the decimal point |
| Quotes | `"` ⠦ … ⠴, `'` ⠠⠦ … ⠴⠄, with the dot-4 form when the mark stands alone |
| Danda | `।` ⠲, `॥` ⠲⠲, abbreviation sign `॰` ⠲ |
| Vedic accents and vocalic l | `॑` ⠵, `॒` ⠷, `ॢ` ⠐⠇, `ॣ` ⠠⠇ — added; they used to be dropped |
| Rupee | no cell in either table: the page writes रु. in Hindi and Rs. in English, never an invented cell |
| Fractions | `¼` ⠹⠂⠌⠲⠼, `½` ⠹⠂⠌⠆⠼, `¾` ⠹⠒⠌⠲⠼: the Indian table expands a fraction into its digits and a slash rather than using a fraction sign, because NIEPVD defines none. Kept as the table has it, not a bug. |
| `ॲ ॵ ॳ ॴ ॶ ॷ` | no cell in the table: counted and warned, not transliterated |
| Contractions, capital signs | none: Bharati Braille has neither |
| Backslash | no cell in the Indian table: counted and warned |

## Deliberate differences from liblouis, with the reason

| Case | Ours | liblouis | Why |
| --- | --- | --- | --- |
| `कअ` | ⠅⠁⠁ | ⠅⠁ | The dot-1 separator for an independent vowel after a consonant is in the Indian teaching and in NIEPVD; the table omits it. |
| `कॠ`, `कॡ` | dot 1 before the vowel | no dot 1 | same rule, same reason |
| `₹` | रु. / Rs. | no cell (an escape) | Neither table has a cell for the rupee sign. |
| ` - ` in Hindi | space, ⠤, space | ⠤⠤ with the spaces swallowed | A cell-by-cell translator cannot delete characters: every cell on screen has to belong to a character the reader typed. |
| `a"b`, `1"1` | ⠠⠶ | ⠠⠶ | agrees; listed because it looks like a mistake and is not |
| `x’` at the end of a word | ⠄ | ⠠⠴ | A possessive apostrophe is an apostrophe; the table only decides from context and there is none at the end of a line. |
| A mark directly before a letter, no space (`,क`, `?क`) | the plain mark | letter sign or an odd cell | Not Hindi word order; the table's output there is an artefact of its letter-sign search. |
| `£` in Hindi | warned, no cell, and the warning names it | ⠼ (the number sign) | The table's value for `£` is the number sign itself, which cannot be right. The page says which character it was. |

## Rules that do not apply to a single-document translator

- UEB emphasis and typeform (rule 4): plain text in, no formatting to carry.
- UEB capitalised passage (1.3): the passage indicator spans lines and needs a terminator; a
  line-by-line translator would have to invent one.
- UEB line and contraction rules (8): Grade 1 has no contractions, and the page never
  hyphenates a word.
- UEB foreign-language and web-address rules (9, 10): the reader picks the language, and
  addresses are translated literally rather than guessed at.
- Bharati Braille contractions and capital signs: they do not exist in the script.

## How the tables are tested

- **576 English cases**: every printable ASCII character plus 90 symbols and accented letters,
  each in four positions (alone, between letters, between digits, after a letter). 574 match
  `en-ueb-g1.ctb`; the two that differ are the apostrophe-at-end case above.
- **384 Hindi cases**: every codepoint in the Devanagari block, alone, after a consonant and
  between consonants. 378 match `hi-in-g1.utb`; the six that differ are the dot-1 separator.
- **150 Hindi mark positions** and **57 English rule cases** (capitals, numbers, ordinals,
  quotes, brackets, dashes, mixed lines): all match except the table artefacts listed above.
- **600-word Hindi corpus**: identical to native liblouis 3.40.0.
- **English Grade 1 and Grade 2 vectors, and 25 paragraphs of *Alice in Wonderland*** through
  the in-page Grade 2 engine: identical to native liblouis 3.40.0.
- **27 cases driven through the page itself** (not the module): every one matches liblouis.
