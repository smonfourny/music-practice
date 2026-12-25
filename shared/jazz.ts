// Approach notes and enclosures: supplied exercises in the steps format described in shared/domain.ts.
// The words, fingerings and order are this app's own. The ideas come from the lessons that each exercise links to.
import type { Link } from './domain'

export const jazzSubcategory = 'Approach notes and enclosures'
const instantBebop: Link = { label: 'Jens Larsen: Chromaticism, Instant Bebop', url: 'https://jenslarsen.nl/chromatic-passing-notes-instant-bebop-guitar-lesson/' }
const fiveLicks: Link = { label: 'Jens Larsen: 5 Chromatic Licks', url: 'https://jenslarsen.nl/5-chromatic-licks-chromatic-enclosures/' }
const anton: Link = { label: 'Anton Schwartz: Approaches & Enclosures', url: 'https://antonjazz.com/approaches-enclosures' }
const diatonic: Link = { label: 'Jazz Guitar Online: The Diatonic Enclosure', url: 'https://www.jazzguitar.be/blog/diatonic-enclosure/' }

const exercise = (name: string, objective: string, minutes: number, bpm: number, links: Link[], steps: string) =>
  ({ name, category: 'improv', subcategory: jazzSubcategory, objective, steps, minutes, bpm, mode: 'spaced' as const, links })

export const jazzExercises = [
  exercise('Approach notes on C7', 'Lead into each chord tone from one fret below, and land on the beat.', 5, 70, [instantBebop, anton],
    `Play: the C7 arpeggio, with the note one fret below before each chord tone.
Goal: you hear C7 all the way through, with chord tones on the beat.
Easier: the lowest three strings only.
Harder: improvise with it, or move it to F7 (fret 13) or G7 (fret 3).
Learn the arpeggio first: low E 8, A 7 10, D 8 10, G 9, B 8 11, high E 8. The notes are C, E, G and B♭.
[Steady click, 16 bars]: one note per click. Chord tones on 1 and 3, approach notes on 2 and 4.
Bars: Low E 8, A 6 7 9 | A 10, D 7 8 9 | D 10, G 8 9, B 7 | B 8 10 11, high E 7 | High E 8, B 10 11 7 | B 8, G 8 9, D 9 | D 10 7 8, A 9 | A 10 6 7, low E 7
[Steady click, 16 bars]: eighth notes. Chord tones on the click, approach notes on the "and" before.
Bars: Low E 8, A 6 7 9 10, D 7 8 9 | D 10, G 8 9, B 7 8 10 11, high E 7 | High E 8, B 10 11 7 8, G 8 9, D 9 | D 10 7 8, A 9 10 6 7, low E 7
[Backbeat, 16 bars]: the same, with clicks on 2 and 4 only.
Bars: Low E 8, A 6 7 9 10, D 7 8 9 | D 10, G 8 9, B 7 8 10 11, high E 7 | High E 8, B 10 11 7 8, G 8 9, D 9 | D 10 7 8, A 9 10 6 7, low E 7`),

  exercise('Enclosures on C7', 'Surround each chord tone, scale note above and one fret below, and land on 1 and 3.', 5, 60, [instantBebop, diatonic],
    `Play: scale note above, one fret below, then the chord tone.
Goal: chord tones land on 1 and 3, and you can sing each one first.
Easier: bars 1 and 2 only.
Harder: below first, then above. Or swing it.
Learn one first. For E: A string 8, 6, 7. For G: D string 7, A string 9, A string 10.
[Steady click, 2 bars]: only count, "1, 2 and 3, 4 and". Chord tones go on 1 and 3.
[Steady click, 16 bars]: the whole C7 arpeggio, up and back down.
Bars: Low E 8, A 8 6 7, D 7, A 9 | A 10, D 10 7 8, G 7, D 9 | D 10, G 10 8 9, B 10 7 | B 8, high E 8, B 10 11, high E 10 7 | High E 8 8, B 10 11 10 7 | B 8, G 10 8 9 7, D 9 | D 10 10 7 8 7, A 9 | A 10 8 6 7, low E 10 7
[Backbeat, 16 bars]: the same. Each enclosure starts on the click.
Bars: Low E 8, A 8 6 7, D 7, A 9 | A 10, D 10 7 8, G 7, D 9 | D 10, G 10 8 9, B 10 7 | B 8, high E 8, B 10 11, high E 10 7 | High E 8 8, B 10 11 10 7 | B 8, G 10 8 9 7, D 9 | D 10 10 7 8 7, A 9 | A 10 8 6 7, low E 10 7`),

  exercise('Longer enclosures', 'Fill two beats with four notes that close in on the target, and arrive on beat 1.', 5, 60, [fiveLicks, anton],
    `Play: two notes from above, two from below, then the target on beat 1.
Goal: the target meets the click, and the line could only end there.
Easier: only the two notes from below, then the target.
Harder: aim for E: A string 8, 5, 6, then 7.
Learn the shape first. For G: D string 7 6, A string 8 9, then 10. For C: G string 7 6, D string 8 9, then 10.
[Steady click, 16 bars]: target on 1, let it ring. Then four eighth notes on "3 and 4 and".
Bars: C: D 10, then D 7 6, A 8 9 | G: A 10, then G 7 6, D 8 9
[Downbeat only, 16 bars]: the same. The one click is your target.
Bars: C: D 10, then D 7 6, A 8 9 | G: A 10, then G 7 6, D 8 9
[Backbeat, 16 bars]: improvise on C7, and enclose C or G every second bar.
Bars: Play freely, enclose from beat 3 | Land on C or G`),

  exercise('Enclosures through a ii-V-I', 'Make the chord changes heard by enclosing the third of each new chord.', 5, 70, [fiveLicks, diatonic],
    `Play: Dm7, G7, Cmaj7. Enclose the third of each new chord: F, B, E.
Goal: your single line makes the chord changes clear.
Easier: only the three targets on beat 1.
Harder: arrive late, on beat 2. Or play it in F or B♭.
Learn the targets first: F is G string 10, B is D string 9, E is G string 9.
[Steady click, 16 bars]: target on 1, let it ring. The next enclosure goes on "4 and".
Bars: Dm7: G 10, then D 10 8 | G7: D 9, then G 10 8 | Cmaj7: G 9 | Cmaj7: rest, then B 8, G 9
[Steady click, 16 bars]: join the targets with chord tones, "1 and 2 and 3, 4 and".
Bars: Dm7: G 10 7, D 10 7, G 7, D 10 8 | G7: D 9, G 7 10, B 8, G 7 10 8 | Cmaj7: G 9, D 10 9, A 10, D 10 | Cmaj7: rest, then B 8, G 9
[Backbeat, 16 bars]: improvise, and enclose the third at every chord change.
Bars: Dm7: aim for F | G7: aim for B | Cmaj7: aim for E | Cmaj7: leave space`),
]
