// Standard movable jazz shapes that chords-db lacks, written by hand. `build-chords.ts` moves each one through all
// twelve keys and puts it through the same note and playability checks as the rest.
// Frets are written for the root that the group names. x is muted.
//
// Compared in December 2026 with the chord pages of jazz-guitar-licks.com, fundamental-changes.com, miketyka.com,
// guitar-chord.org and chords.gock.net. Nothing was imported from them. Most of them show frets and no fingers, so only
// the common seventh chords have a published fingering behind them. Some rootless shapes were found under the name of
// another chord with the same notes, such as F#9 for C7b9b13. No page showed these:
//   G13sus4 3-x-3-5-5-x, Cm13 x-3-1-3-3-5, C7b9b13 x-3-2-3-2-4, the 5th-string shells of m6 and mmaj7,
//   and rootless Cm69 x-6-7-7-8-x, C7#9b13 x-7-8-8-9-x and Cm11 x-8-8-8-8-x.

/** [type, frets, fingers] */
type Shape = [string, string, string]
export const jazzShapes: { root: string; rootless?: boolean; shapes: Shape[] }[] = [
  { root: 'G', shapes: [ // Root on the 6th string: shells
    ['maj7', '3-x-4-4-x-x', '103400'], ['7', '3-x-3-4-x-x', '102300'], ['m7', '3-x-3-3-x-x', '203300'], ['m7b5', '3-x-3-3-2-x', '203410'],
    ['6', '3-x-2-4-x-x', '201300'], ['m6', '3-x-2-3-x-x', '201300'], ['mmaj7', '3-x-4-3-x-x', '103200'],
    // Four and five notes
    ['maj7', '3-x-4-4-3-x', '103420'], ['7', '3-x-3-4-3-x', '102430'], ['m7', '3-x-3-3-3-x', '203330'], ['6', '3-x-2-4-3-x', '201430'], ['m6', '3-x-2-3-3-x', '201330'],
    ['dim7', '3-x-2-3-2-x', '201310'], ['13', '3-x-3-4-5-x', '102340'], ['7b13', '3-x-3-4-4-x', '102340'], ['13b9', '3-x-3-4-5-4', '102343'],
    ['m13', '3-x-3-3-5-x', '102340'], ['m11', '3-x-3-3-1-x', '203410'], ['13sus4', '3-x-3-5-5-x', '102340'],
  ] },
  { root: 'C', shapes: [ // Root on the 5th string: shells
    ['maj7', 'x-3-2-4-x-x', '021300'], ['7', 'x-3-2-3-x-x', '021300'], ['m7', 'x-3-1-3-x-x', '021300'], ['m7b5', 'x-3-4-3-4-x', '013240'],
    ['6', 'x-3-2-2-x-x', '021100'], ['m6', 'x-3-1-2-x-x', '031200'], ['mmaj7', 'x-3-1-4-x-x', '031400'],
    // Four and five notes
    ['maj7', 'x-3-5-4-5-x', '013240'], ['7', 'x-3-5-3-5-x', '013140'], ['m7', 'x-3-5-3-4-x', '013120'], ['m6', 'x-3-5-2-4-x', '024130'], ['dim7', 'x-3-4-2-4-x', '023140'],
    ['maj9', 'x-3-2-4-3-x', '021430'], ['9', 'x-3-2-3-3-x', '021330'], ['m9', 'x-3-1-3-3-x', '021340'], ['69', 'x-3-2-2-3-x', '021130'],
    ['9sus4', 'x-3-3-3-3-x', '011110'], ['13sus4', 'x-3-3-3-3-5', '011114'], ['13', 'x-3-2-3-3-5', '021334'], ['m13', 'x-3-1-3-3-5', '021334'], ['m13', 'x-3-x-3-4-5', '010234'],
    ['7b9', 'x-3-2-3-2-x', '021310'], ['7#9', 'x-3-2-3-4-x', '021340'], ['7b13', 'x-3-2-3-x-4', '021304'], ['13b9', 'x-3-2-3-2-5', '021314'],
    ['7b9b13', 'x-3-2-3-2-4', '021314'], ['7#9b13', 'x-3-2-3-4-4', '021344'], ['7#11', 'x-3-4-3-5-x', '012130'], ['maj7#11', 'x-3-4-4-5-x', '012340'],
  ] },
  { root: 'F', shapes: [ // Root on the 4th string
    ['maj7', 'x-x-3-5-5-5', '001333'], ['7', 'x-x-3-5-4-5', '001324'], ['m7', 'x-x-3-5-4-4', '001322'], ['m7b5', 'x-x-3-4-4-4', '001333'], ['dim7', 'x-x-3-4-3-4', '001324'],
  ] },
  { root: 'C', rootless: true, shapes: [ // The bass has the root. Third or seventh near the bottom, on the middle or top four strings.
    ['maj9', 'x-7-9-7-8-x', '013120'], ['maj9', 'x-x-2-4-3-3', '001322'], ['69', 'x-7-7-7-8-x', '011120'], ['69', 'x-x-2-2-3-3', '001122'],
    ['9', 'x-7-8-7-8-x', '013240'], ['9', 'x-x-2-3-3-3', '001333'], ['13', 'x-7-8-7-10-x', '012140'], ['13', 'x-x-2-3-3-5', '001234'], ['13', 'x-x-8-9-10-10', '001234'],
    ['m9', 'x-6-8-7-8-x', '013240'], ['m9', 'x-x-1-3-3-3', '001333'], ['m11', 'x-8-8-8-8-x', '011110'], ['m11', 'x-x-3-3-4-3', '001121'], ['m69', 'x-6-7-7-8-x', '012340'], ['m69', 'x-x-1-2-3-3', '001234'],
    ['7b9', 'x-7-8-6-8-x', '023140'], ['7b9', 'x-x-2-3-2-3', '001324'], ['7b9b13', 'x-7-8-6-9-x', '023140'], ['7#9b13', 'x-7-8-8-9-x', '012340'], ['7#9b13', 'x-x-2-3-4-4', '001234'],
    ['13b9', 'x-7-8-6-10-x', '023140'], ['13b9', 'x-x-8-9-10-9', '001243'], ['9#11', 'x-7-8-7-7-x', '012110'], ['9#11', 'x-x-2-3-3-2', '001231'], ['9sus4', 'x-8-8-7-8-x', '023140'],
  ] },
]
