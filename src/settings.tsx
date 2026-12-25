import { useState } from 'react'
import { Plus, X } from 'lucide-react'
import type { Category } from '../shared/domain'
import { newId, useStore } from './store'
import { ConfirmButton, Dot, number, PageHead, Panel, text, useSubmit } from './ui'

export function SettingsPage() {
  const { data, saveSettings, save, signOut, deleteAccount, say } = useStore(), s = data.settings
  const form = useSubmit(async f => {
    const n = (k: string, or: number) => number(f, k) ?? or
    if (await saveSettings({ restWeekdays: f.getAll('rest').map(Number), focusCategory: text(f, 'focus'), blockMinutes: n('blockMinutes', 5), microbreakSeconds: n('microbreakSeconds', 0), breakEveryMinutes: n('breakEveryMinutes', 25), breakMinutes: n('breakMinutes', 5) })) say('Settings saved')
  })
  const add = useSubmit(async f => { await save('categories', newId(), { name: text(f, 'name'), color: '#7a8b99', subcategories: [], position: Math.max(0, ...data.categories.map(c => c.position)) + 1 }) })
  const exportData = () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    Object.assign(document.createElement('a'), { href: url, download: 'practice-room.json' }).click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  return <><PageHead title="Settings" />
    <Panel title="Practice plan"><form className="pad" onSubmit={form.onSubmit}>
      <label>Main focus<select name="focus" defaultValue={s.focusCategory}><option value="">None</option>{data.categories.filter(c => !c.archived).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <p className="hint">Focus work comes early each day, and guided sessions return to it at least twice.</p>
      <fieldset className="plain"><legend>Regular rest days</legend><div className="weekdays">{['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d, i) => <label key={d} className="checkbox-line"><input type="checkbox" name="rest" value={(i + 1) % 7} defaultChecked={s.restWeekdays.includes((i + 1) % 7)} /> {d}</label>)}</div></fieldset>
      <div className="form-row"><label>Block length (minutes)<input name="blockMinutes" type="number" required min="1" max="30" defaultValue={s.blockMinutes} /></label><label>Pause between blocks (seconds)<input name="microbreakSeconds" type="number" required min="0" max="120" defaultValue={s.microbreakSeconds} /></label></div>
      <div className="form-row"><label>Long break after (minutes)<input name="breakEveryMinutes" type="number" required min="10" max="90" defaultValue={s.breakEveryMinutes} /></label><label>Long break (minutes)<input name="breakMinutes" type="number" required min="1" max="30" defaultValue={s.breakMinutes} /></label></div>
      <p className="hint">Molly Gebrian suggests changing material every 2 to 5 minutes, and at least 5 minutes of break every 25 to 30.</p>
      <button className="primary" disabled={form.busy}>Save</button></form></Panel>
    <Panel title="Categories" sub="Rename them, or change their subcategories">{data.categories.map(c => <CategoryRow key={c.id} category={c} />)}
      <form className="inline-form" onSubmit={async e => { const el = e.currentTarget; await add.onSubmit(e); el.reset() }}><input name="name" required maxLength={200} aria-label="New category" placeholder="New category" /><button className="secondary small" disabled={add.busy}><Plus size={14} /> Add</button></form></Panel>
    <Panel title="Account" sub={`${data.user.name} · ${data.user.email}`}><div className="pad actions"><button className="secondary" onClick={exportData}>Download my data</button><button className="secondary" onClick={() => void signOut()}>Sign out</button><ConfirmButton confirm="Delete everything for good?" onConfirm={() => void deleteAccount()}>Delete my account</ConfirmButton></div></Panel>
    <p className="hint">The schedule is inspired by Molly Gebrian's <cite>Learn Faster, Perform Better</cite> (Oxford University Press, 2024). The spacing clusters follow the example she gives. How your ratings move an exercise along is this app's own rule, which she has not tested or endorsed.</p></>
}

function CategoryRow({ category: c }: { category: Category }) {
  const { data, save, remove } = useStore(), [open, setOpen] = useState(false)
  const used = (s: string) => data.exercises.some(e => e.category === c.id && e.subcategory === s), inUse = data.exercises.some(e => e.category === c.id) || data.logs.some(l => l.category === c.id)
  const update = (change: Partial<Category>) => save('categories', c.id, { ...c, ...change })
  const addSub = useSubmit(async f => { const v = text(f, 'sub'); if (v && !c.subcategories.includes(v)) await update({ subcategories: [...c.subcategories, v] }) })
  return <div className="category"><div className="simple-row"><Dot category={c} /><div className="grow"><strong>{c.name}</strong>{c.archived && ' (hidden)'}<p>{c.subcategories.join(' · ') || 'No subcategories'}</p></div><button className="secondary small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : 'Edit'}</button></div>
    {open && <div className="pad"><div className="form-row"><label>Name<input defaultValue={c.name} maxLength={200} onBlur={e => { const v = e.target.value.trim(); if (v && v !== c.name) void update({ name: v }) }} /></label><label>Color<input type="color" defaultValue={c.color} onBlur={e => { if (e.target.value !== c.color) void update({ color: e.target.value }) }} /></label></div>
      <div className="chips tight">{c.subcategories.map(s => <span className="tag" key={s}>{s}<button className="icon" aria-label={`Remove ${s}`} disabled={used(s)} title={used(s) ? 'Used by an exercise' : undefined} onClick={() => void update({ subcategories: c.subcategories.filter(x => x !== s) })}><X size={12} /></button></span>)}</div>
      <form className="inline-form flush" onSubmit={async e => { const el = e.currentTarget; await addSub.onSubmit(e); el.reset() }}><input name="sub" required maxLength={120} aria-label={`New subcategory in ${c.name}`} placeholder="New subcategory" /><button className="secondary small" disabled={addSub.busy}>Add</button></form>
      {inUse ? <button className="subtle flush" onClick={() => void update({ archived: !c.archived })}>{c.archived ? 'Show this category again' : 'Hide from new exercises'}</button> : <ConfirmButton confirm="Delete for good?" onConfirm={() => void remove('categories', c.id)}>Delete category</ConfirmButton>}</div>}</div>
}
