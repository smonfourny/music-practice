export type Rating = 'struggled' | 'needs-work' | 'comfortable' | 'solid'
export type Mode = 'spaced' | 'routine' | 'flexible'
export type Category = {id:string; name:string; subcategories:string[]; color:string}
export type Exercise = {id:string; name:string; category:string; subcategory:string; objective:string; minutes:number; bpm?:number; targetBpm?:number; mode:Mode; schedule:Schedule; pieceId?:string; archived?:boolean}
export type Piece = {id:string; name:string; artist:string; notes:string}
export type Schedule = {step:number; due:string; lastPractice?:string}
export type Log = {id:string; exerciseId?:string; pieceId?:string; name:string; category?:string; date:string; minutes?:number; bpm?:number; rating?:Rating; notes:string}
export type Data = {categories:Category[]; exercises:Exercise[]; pieces:Piece[]; logs:Log[]}
export const id=()=>crypto.randomUUID()
export function localDate(d=new Date()) { return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-') }
export function plusDays(date:string,n:number) { const d=new Date(date+'T12:00:00'); d.setDate(d.getDate()+n);return localDate(d) }
export const gaps=[1,1,2,2,2,8,1,1,15,1,1,22,30] as const
export const phase=(step:number)=>step<3?'Acquisition':step<6?'Developing':step<9?'Consolidation':step<12?'Long-term retention':'Maintenance'
// Gebrian-inspired review clusters. This is a product heuristic, not a validated clinical or educational algorithm.
export function advance(s:Schedule,date:string,rating?:Rating): Schedule {
  if(s.lastPractice && date<=s.lastPractice) return s
  if(!rating) return {...s,lastPractice:date,due:plusDays(date,1)}
  if(rating==='struggled') return {step:Math.max(0,s.step-2),due:plusDays(date,1),lastPractice:date}
  if(rating==='needs-work') return {...s,due:plusDays(date,1),lastPractice:date}
  const step=Math.min(s.step+1,gaps.length-1)
  return {step,due:plusDays(date,gaps[Math.min(s.step,gaps.length-1)]),lastPractice:date}
}
export const due=(e:Exercise,date:string)=>!e.archived&&e.mode!=='flexible'&&(e.mode==='routine'||e.schedule.due<=date)
export function interleave(items:Exercise[]):Exercise[] {
 const remaining=[...items];const result:Exercise[]=[]
 while(remaining.length){ const prev=result.at(-1);let ix=remaining.findIndex(e=>e.category!==prev?.category);if(ix<0)ix=0;result.push(remaining.splice(ix,1)[0]) }return result
}
export const defaultCategories:Category[]=[
{id:'warmup',name:'Warm-up',color:'#b77952',subcategories:['Exercices chromatiques','Hammer-on / pull-offs','Alternate picking','Finger independence']},
{id:'reading',name:'Reading',color:'#507b9b',subcategories:['Lecture','Notes sur le manche','Sight-reading']},
{id:'rhythm',name:'Chords and Rhythm',color:'#a98b43',subcategories:['Nouveaux accords','Rythmes à la croche','Rythmes à la double-croche','Chord transitions','Internal pulse']},
{id:'scales',name:'Scales',color:'#598775',subcategories:['Gammes majeures','Gammes blues','Exercices en tierces','Arpèges','Pentatonic scales']},
{id:'improv',name:'Improvisation',color:'#9275a4',subcategories:['Blues - suivre les accords (CAGED)','Blues - une seule gamme le long du manche','Viser les guide tones','Phrasing']},
{id:'repertoire',name:'Repertoire',color:'#ca826e',subcategories:['Monter un standard jazz','Songs','Riffs','Solos','Passages']}]
export function demo():Data {
 const today=localDate()
 const exercise=(name:string,category:string,subcategory:string,objective:string,minutes:number,bpm?:number,mode:Mode='spaced',pieceId?:string):Exercise=>({id:id(),name,category,subcategory,objective,minutes,bpm,mode,schedule:{step:0,due:today},pieceId})
 const piece={id:id(),name:'Jazz standard — example',artist:'',notes:'Example piece. Replace this with your own repertoire.'}
 return {categories:defaultCategories, pieces:[piece],exercises:[
 exercise('Chromatic warm-up','warmup','Exercices chromatiques','Keep both hands relaxed; focus on even articulation.',3,60,'routine'),
 exercise('A major scale','scales','Gammes majeures','Ascending and descending, with consistent alternate picking.',4,80),
 exercise('Eighth-note rhythm','rhythm','Rythmes à la croche','Count aloud and feel the downbeat before playing.',3,70),
 exercise('Intro — difficult passage','repertoire','Passages','Work on one small section at a comfortable tempo.',4,60,'spaced',piece.id),
 exercise('Notes on the fretboard','reading','Notes sur le manche','Find notes without counting frets.',4),
 {...exercise('Blues — guide tones','improv','Viser les guide tones','Target thirds and sevenths.',5),schedule:{step:6,due:plusDays(today,2)}}],logs:[]}
}
