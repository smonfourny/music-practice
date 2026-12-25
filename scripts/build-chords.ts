// Turns tombatossals/chords-db into public/chords.json, keeping only voicings that pass our checks.
// Usage: node scripts/build-chords.ts <path to chords-db/lib/guitar.json>
// Source used: https://github.com/tombatossals/chords-db at df06fa7b425cf5fd29485ff6591236b3557e3fac (MIT, David Rubert)
import { readFileSync, writeFileSync } from 'node:fs'
import { harmonyProblems, midi, NOTES, playabilityProblems, qualities } from '../shared/chords.ts'

type Position = { frets: number[]; fingers: number[]; baseFret: number; midi: number[] }
type Source = { chords: Record<string, { key: string; suffix: string; positions: Position[] }[]> }
const source: Source = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const enharmonic: Record<string, string> = { 'G#': 'Ab', 'D#': 'Eb' }
const rejected: Record<string, number> = {}
const reject = (why: string) => { rejected[why] = (rejected[why] ?? 0) + 1 }
let total = 0, kept = 0

const out: Record<string, Record<string, [string, string][]>> = Object.fromEntries(NOTES.map(n => [n, {}]))
for (const [key, chords] of Object.entries(source.chords)) {
  const root = key.replace('sharp', '#')
  for (const chord of chords) {
    let [base, bassName] = chord.suffix.split('/')
    if (bassName) { bassName = enharmonic[bassName] ?? bassName; base = base === '' ? 'major' : base === 'm' ? 'minor' : base }
    const quality = qualities.find(x => x.suffix === base)
    for (const p of chord.positions) {
      total++
      if (!quality) { reject(`duplicate or unknown type "${chord.suffix}"`); continue }
      const frets = p.frets.map(f => (f > 0 ? f + p.baseFret - 1 : f))
      const fingers = p.fingers.map(f => Math.max(f, 0)) // A few entries mark a muted string's finger as -1.
      const problems = [
        ...harmonyProblems(frets, NOTES.indexOf(root), quality, bassName ? NOTES.indexOf(bassName) : undefined).map(x => x.replace(/^\S+/, 'a note')),
        ...playabilityProblems({ frets, fingers }),
      ]
      if (midi(frets).join() !== p.midi.join()) problems.push('frets and notes in the source disagree')
      if (problems.length) { reject(problems[0]); continue }
      const list = (out[root][bassName ? `${base}/${bassName}` : base] ??= [])
      const code = frets.map(f => (f < 0 ? 'x' : f)).join('-')
      if (list.some(v => v[0] === code)) { reject('duplicate voicing'); continue }
      list.push([code, fingers.join('')])
      kept++
    }
  }
}
// Lowest position first: open shapes are the ones to learn first.
const position = (code: string) => Math.max(...code.split('-').map(f => Number(f) || 0))
for (const types of Object.values(out)) for (const list of Object.values(types)) list.sort((a, b) => position(a[0]) - position(b[0]))
writeFileSync('public/chords.json', JSON.stringify(out))
console.log(`Kept ${kept} of ${total} voicings.`, rejected)
for (const root of NOTES) for (const x of qualities) if (!out[root][x.suffix]) console.log(`No voicing left: ${root} ${x.suffix}`)
