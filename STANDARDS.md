# Standards this page follows

Two authorities, and a rule for when they disagree.

| Text | Authority | Version |
| --- | --- | --- |
| Hindi | Bharti Braille, as published by NIEPVD / the Braille Council of India | current edition (NIEPVD, 4 January 2026) |
| English | Unified English Braille (UEB), International Council on English Braille | current edition (ICEB) |

**liblouis 3.40.0** is our engine and our build. For English it is also the test oracle: our
output is compared against `en-ueb-g1.ctb` and `en-ueb-g2.ctb` for every regression run. For
Hindi it is a cross-check only. Where a liblouis cell disagrees with the Indian standard,
**the Indian standard wins and our side changes.**

## Where we follow NIEPVD over liblouis

| Case | NIEPVD (what we do) | liblouis `hi-in-g1.utb` | Note |
| --- | --- | --- | --- |
| Full stop `।`/`.` at the end of a Hindi sentence | `.` = ⠨ (dots 46) | ⠈⠲ (4 256) for an isolated `.`; 46 inside a number | We use 46 everywhere. In running text liblouis agrees, so the disagreement is only for an isolated period. |
| Hindi punctuation generally | `?` ⠈⠦, `!` ⠈⠖, `;` ⠈⠆, `:` ⠈⠒, `'` ⠈⠄, `(` and `)` ⠈⠶ | same values | Our own table was the outlier here, not liblouis; it now matches the Indian table. |
| Symbols `× ÷ © ® ™ § ¶ • ′ ″ ·` | Indian cells, e.g. `×` ⠡ (16), `÷` ⠈⠌ (4 34) | same | Previously dropped silently; now emitted. |
| Backslash `\` | no cell in the Indian table either | dropped | We count it and warn instead of dropping it silently. |
| `ॲ ॵ ॳ ॴ ॶ ॷ` | no cell in the table liblouis carries | transliterated | We warn rather than invent or transliterate. |
| `ॠ` ⠠⠗ (6 1235), `ॡ` ⠠⠇ (6 123) | from the Indian table | same | Previously dropped; now translated. |

Nothing else differs: on a 600-word Hindi corpus our cells are identical to
`hi-in-g1.utb`, and the punctuation above is the only place we deliberately diverge.

## UEB contextual rules not implemented

A letter sign (⠰) is required before `! , ; : ?` when the mark sits between two letters
(`a,a` → `a ⠰⠂ a`), because those cells are also Grade 2 groupsigns (`⠂` ea, `⠆` bb,
`⠒` cc, `⠢` en). liblouis applies this; we do not yet, so our English differs from UEB
inside a word. The page is waiting on a decision before changing it.

In running text — punctuation after a word, which is the normal case — our English matches
`en-ueb-g1.ctb` for all 94 printable ASCII characters.

## How the Hindi table is tested

- 600-word corpus (consonants × matras, conjuncts, nukta, and every word from the lessons):
  identical to native liblouis 3.40.0.
- Every Hindi string in the audit set: matched against the Indian values above.
- Devanagari digits, the number sign once per run, `क्ष` `ज्ञ`, `ड़` `ढ़`, the dot-1 rule for
  an independent vowel after a consonant, `ँ ं ः ऽ ॐ`, danda and double danda: unchanged and
  verified.
