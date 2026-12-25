import {describe,it,expect} from 'vitest'
import {advance,plusDays,interleave,demo,due} from './domain'
describe('spaced scheduling',()=>{
 it('uses practice clusters with week and two-week breaks',()=>{
 let s={step:0,due:'2026-01-01'}; const dates:string[]=[]
 for(let i=0;i<11;i++){dates.push(s.due);s=advance(s,s.due,'comfortable')}
 expect(dates).toEqual(['2026-01-01','2026-01-02','2026-01-03','2026-01-05','2026-01-07','2026-01-09','2026-01-17','2026-01-18','2026-01-19','2026-02-03','2026-02-04'])
 })
 it('shortens spacing after struggle',()=>expect(advance({step:9,due:'2026-01-01'},'2026-01-03','struggled')).toEqual({step:7,due:'2026-01-04',lastPractice:'2026-01-03'}))
 it('does not advance twice on the same date or retroactively',()=>{const s=advance({step:0,due:'2026-01-01'},'2026-01-01','solid');expect(advance(s,'2026-01-01','solid')).toEqual(s);expect(advance(s,'2025-12-30','solid')).toEqual(s)})
 it('uses actual practice date when overdue',()=>expect(advance({step:2,due:'2026-01-01'},'2026-01-09','solid').due).toBe('2026-01-11'))
 it('does not advance an unassessed practice',()=>expect(advance({step:5,due:'2026-01-01'},'2026-01-01').step).toBe(5))
 it('handles monthly and year rollovers',()=>expect(plusDays('2026-12-31',1)).toBe('2027-01-01'))
 it('does not include future or flexible items',()=>{const e=demo().exercises[0];expect(due({...e,mode:'spaced',schedule:{step:0,due:'2030-01-01'}},'2026-01-01')).toBe(false);expect(due({...e,mode:'flexible'},'2026-01-01')).toBe(false)})
 it('alternates categories where possible',()=>{const a=demo().exercises; const x=interleave([a[1],{...a[1],id:'other'},a[2]]);expect(x.map(e=>e.category)).toEqual(['scales','rhythm','scales'])})
})
