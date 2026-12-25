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
    `An approach note is a note just before the one you are aiming for. Here you aim for the notes of C7 (C, E, G and B♭), each from one fret below.
Learn the C7 arpeggio without a click, from low to high: low E 8, A 7 10, D 8 10, G 9, B 8 11, high E 8.
Start the [Steady click, 16 bars] and play one note on each click. The chord tones fall on beats 1 and 3, the approach notes on 2 and 4.
Bars: Low E 8, A 6 7 9 | A 10, D 7 8 9 | D 10, G 8 9, B 7 | B 8 10 11, high E 7 | High E 8, B 10 11 7 | B 8, G 8 9, D 9 | D 10 7 8, A 9 | A 10 6 7, low E 7
Play the same notes as eighth notes for [Steady click, 16 bars]. Now every chord tone is on a click and every approach note is on the "and" before it.
Bars: Low E 8, A 6 7 9 10, D 7 8 9 | D 10, G 8 9, B 7 8 10 11, high E 7 | High E 8, B 10 11 7 8, G 8 9, D 9 | D 10 7 8, A 9 10 6 7, low E 7
Keep going over the [Backbeat, 16 bars]. The click is now only on 2 and 4.
Bars: Low E 8, A 6 7 9 10, D 7 8 9 | D 10, G 8 9, B 7 8 10 11, high E 7 | High E 8, B 10 11 7 8, G 8 9, D 9 | D 10 7 8, A 9 10 6 7, low E 7
Got it when: you hear C7 all the way through, because the chord tones are on the beat and the approach notes only lean into them.
Easier: stay on the lowest three strings, up and back down.
Harder: improvise with the arpeggio and add an approach note only where you want one, or move the shape to F7 at fret 13 or G7 at fret 3.`),

  exercise('Enclosures on C7', 'Surround each chord tone, scale note above and one fret below, and land on 1 and 3.', 5, 60, [instantBebop, diatonic],
    `An enclosure plays a note on each side of your target before the target itself. Here it is the next scale note above, then one fret below, then the chord tone.
Learn one without a click. For E on the A string that is 8, 6, 7: F, D♯, E. Then find the one for G: D string 7, A string 9, A string 10.
Count "1, 2 and 3, 4 and" with the [Steady click, 2 bars]. The chord tones go on 1 and 3, and the two notes around the next one go on "2 and" and "4 and".
Play it through the whole C7 arpeggio for [Steady click, 16 bars], up and back down.
Bars: Low E 8, A 8 6 7, D 7, A 9 | A 10, D 10 7 8, G 7, D 9 | D 10, G 10 8 9, B 10 7 | B 8, high E 8, B 10 11, high E 10 7 | High E 8 8, B 10 11 10 7 | B 8, G 10 8 9 7, D 9 | D 10 10 7 8 7, A 9 | A 10 8 6 7, low E 10 7
Play it again over the [Backbeat, 16 bars]. The click on 2 and 4 is where each enclosure starts.
Bars: Low E 8, A 8 6 7, D 7, A 9 | A 10, D 10 7 8, G 7, D 9 | D 10, G 10 8 9, B 10 7 | B 8, high E 8, B 10 11, high E 10 7 | High E 8 8, B 10 11 10 7 | B 8, G 10 8 9 7, D 9 | D 10 10 7 8 7, A 9 | A 10 8 6 7, low E 10 7
Got it when: the chord tones land on 1 and 3 without a rush, and you can sing the target before you play it.
Easier: practice bars 1 and 2 only, or repeat one enclosure until it feels like a single movement.
Harder: turn it around, below first and then above, or swing the eighth notes.`),

  exercise('Longer enclosures', 'Fill two beats with four notes that close in on the target, and arrive on beat 1.', 5, 60, [fiveLicks, anton],
    `This enclosure has four notes: two come down from above, two come up from below, and the target follows. For G they are A, A♭, F, F♯, then G.
Learn the shape without a click. For G: D string 7 6, A string 8 9, then 10. For C it is the same shape one string higher: G string 7 6, D string 8 9, then 10.
Start the [Steady click, 16 bars]. Play the target on beat 1 and let it ring through beat 2. The four notes are eighth notes on "3 and 4 and", and they lead into the next bar.
Bars: C: D 10, then D 7 6, A 8 9 | G: A 10, then G 7 6, D 8 9
Do the same with the [Downbeat only, 16 bars]. The one click in each bar is your target.
Bars: C: D 10, then D 7 6, A 8 9 | G: A 10, then G 7 6, D 8 9
Improvise on C7 over the [Backbeat, 16 bars]. Play freely in the first bar and use a long enclosure to land on C or G in the second.
Bars: Play freely, enclose from beat 3 | Land on C or G
Got it when: the target meets the click in the second stage, and the line sounds as if it could only end there.
Easier: play only the last two notes from below, then the target. Add the two from above later.
Harder: aim for E, the third. Use one note from above and two from below, A string 8, 5, 6, then 7, because F♯ stands out over C7.`),

  exercise('Enclosures through a ii-V-I', 'Make the chord changes heard by enclosing the third of each new chord.', 5, 70, [fiveLicks, diatonic],
    `The chords are Dm7, G7 and Cmaj7, a ii-V-I in C. You aim for the third of each one: F, then B, then E. The enclosure is on beat 4 of the bar before, so it already points to the next chord.
Learn the three targets on the G and D strings: F is G string 10, B is D string 9, E is G string 9.
Start the [Steady click, 16 bars]. Play the target on beat 1 and let it ring. Then play the two notes of the next enclosure on "4 and".
Bars: Dm7: G 10, then D 10 8 | G7: D 9, then G 10 8 | Cmaj7: G 9 | Cmaj7: rest, then B 8, G 9
Join the targets with chord tones for [Steady click, 16 bars]. Play "1 and 2 and 3, 4 and".
Bars: Dm7: G 10 7, D 10 7, G 7, D 10 8 | G7: D 9, G 7 10, B 8, G 7 10 8 | Cmaj7: G 9, D 10 9, A 10, D 10 | Cmaj7: rest, then B 8, G 9
Improvise over the [Backbeat, 16 bars], as if it were your drummer. Whatever you play, enclose the third when the chord changes.
Bars: Dm7: aim for F | G7: aim for B | Cmaj7: aim for E | Cmaj7: leave space
Got it when: someone could name the chord changes from your single line alone.
Easier: leave out the enclosures and play only the three targets on beat 1. Then add one enclosure at a time.
Harder: start the enclosure on beat 1, so that the target arrives late, on beat 2. Or play it in F or B♭.`),
]
