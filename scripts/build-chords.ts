// Turns tombatossals/chords-db into public/chords.json, keeping only voicings that pass our checks.
// Usage: node scripts/build-chords.ts <path to chords-db/lib/guitar.json>
// Source used: https://github.com/tombatossals/chords-db at df06fa7b425cf5fd29485ff6591236b3557e3fac (MIT, David Rubert)
import { readFileSync, writeFileSync } from 'node:fs'
import { barresMutedString, harmonyProblems, midi, NOTES, playabilityProblems, qualities, ROOTLESS, withoutRoot } from '../shared/chords.ts'
import { jazzShapes } from './jazz-shapes.ts'

type Position = { frets: number[]; fingers: number[]; baseFret: number; midi: number[] }
type Source = { chords: Record<string, { key: string; suffix: string; positions: Position[] }[]> }
const source: Source = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const enharmonic: Record<string, string> = { 'G#': 'Ab', 'D#': 'Eb' }
// Fingerings in chords-db that lay the index finger across the muted A string where a cleaner grip exists. By type and
// original fingers. The others of this kind stay: a neighbouring finger can deaden the string, or no better grip exists.
const refingered: Record<string, string> = { '7b9 101213': '201314', '13 101234': '102344', 'aug9 101234': '102334' }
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
      let fingers = p.fingers.map(f => Math.max(f, 0)) // A few entries mark a muted string's finger as -1.
      const better = refingered[`${base} ${fingers.join('')}`]
      if (better && barresMutedString(frets, fingers)) fingers = [...better].map(Number)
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
// Our own movable shapes, in every key.
let added = 0
for (const { root: from, rootless, shapes } of jazzShapes) for (const [type, code, fingers] of shapes) {
  const quality = qualities.find(x => x.suffix === type)!, written = code.split('-').map(f => (f === 'x' ? -1 : Number(f)))
  const wrong = harmonyProblems(written, NOTES.indexOf(from), rootless ? withoutRoot(quality) : quality)
  if (wrong.length) throw new Error(`${from}${type} ${code}: ${wrong}`)
  if (barresMutedString(written, [...fingers].map(Number))) throw new Error(`${from}${type} ${code}: a barre covers a muted string`)
  let keys = 0
  for (let up = 0; up < 12; up++) {
    const root = NOTES[(NOTES.indexOf(from) + up) % 12]
    // Each key once, at the lowest place on the neck where no string is open and a hand can hold it.
    const frets = [up - 12, up].map(n => written.map(f => (f < 0 ? f : f + n))).find(f => f.every((x, i) => written[i] < 0 || x > 0) && !playabilityProblems({ frets: f, fingers: [...fingers].map(Number) }).length)
    if (!frets) continue
    keys++
    const list = (out[root][rootless ? type + ROOTLESS : type] ??= []), shape = frets.map(f => (f < 0 ? 'x' : f)).join('-')
    if (!list.some(v => v[0] === shape)) { list.push([shape, fingers]); added++ }
  }
  if (keys < 8) console.log(`Only ${keys} keys: ${from}${type} ${code}`)
}
// Lowest position first: open shapes are the ones to learn first.
const position = (code: string) => Math.max(...code.split('-').map(f => Number(f) || 0))
for (const types of Object.values(out)) for (const list of Object.values(types)) list.sort((a, b) => position(a[0]) - position(b[0]))
writeFileSync('public/chords.json', JSON.stringify(out))
console.log(`Kept ${kept} of ${total} voicings and added ${added} of our own.`, rejected)
for (const root of NOTES) for (const x of qualities) if (!out[root][x.suffix]) console.log(`No voicing left: ${root} ${x.suffix}`)
