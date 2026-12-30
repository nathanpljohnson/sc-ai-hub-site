const KEY = 'sc-ai-hub'
const STATUSES = ['To contact', 'Contacted', 'Meeting set', 'Met', 'Follow up', 'Not now']
const AREAS = [
  ['furman', 'Represents Furman'],
  ['near', 'Within 10 miles of Furman'],
  ['greenville', 'Rest of Greenville County'],
  ['around', 'Within 20 miles of Furman'],
  ['else', 'Rest of South Carolina'],
]
const REG_AI = 'Regulations, AI and Cybersecurity'
const $ = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const slug = id => id.replace('.', '')
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const nice = iso => new Date(iso + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const fresh = () => ({ people: {}, bills: {}, tasks: [] })

let data, people, bills, state = load()

function clean(raw) {
  const s = fresh()
  const object = x => x && typeof x === 'object' && !Array.isArray(x)
  if (!object(raw)) return s
  if (object(raw.people)) for (const [k, v] of Object.entries(raw.people)) {
    if (object(v)) s.people[k] = { status: STATUSES.includes(v.status) ? v.status : STATUSES[0], date: String(v.date || ''), next: String(v.next || ''), notes: String(v.notes || '') }
  }
  if (object(raw.bills)) for (const [k, v] of Object.entries(raw.bills)) if (typeof v === 'string' && v) s.bills[k] = v
  if (Array.isArray(raw.tasks)) s.tasks = raw.tasks.filter(object).map(t => ({ text: String(t.text || ''), due: String(t.due || ''), done: !!t.done }))
  return s
}

function load() {
  try { return clean(JSON.parse(localStorage.getItem(KEY))) } catch { return fresh() }
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
    return true
  } catch {
    warn("Your browser isn't letting this page save. Download a backup before you close it.")
    return false
  }
}

function warn(text) {
  $('alert').textContent = text
  $('alert').hidden = false
}

const seat = p => `${p.party[0]}, ${p.chamber} District ${p.district}`
const onAI = p => !!p.ai_role || p.committees.some(c => c.name === REG_AI)
const inFront = p => data.bills.filter(b => b.chamber === p.chamber && p.committees.some(c => c.name === b.committee))
const billLink = id => {
  const b = bills.get(id)
  return `<a href="#${b.key}"><b>${esc(b.bill)}</b> ${esc(b.name)}</a>`
}

/* Legislators */

function personRow(p) {
  const mine = state.people[p.code]
  const chairs = p.committees.filter(c => c.role).sort((a, b) => (b.role === 'Chair') - (a.role === 'Chair')).map(c => `${c.role}, ${c.name}`)
  return `<details data-person="${p.id}"><summary>
<div><b>${esc(p.name)}</b><span>${seat(p)}</span></div>
<div><span>${esc(p.committees.map(c => c.name).join('; ') || 'No committees listed')}</span></div>
<div>${onAI(p) ? '<span class="flag">AI committee</span>' : ''}${chairs.length ? `<span>${esc(chairs[0])}</span>` : ''}${mine ? `<span><b>${esc(mine.status)}</b></span>` : ''}<span>${esc(p.counties)}</span></div>
</summary></details>`
}

function sponsorList(items) {
  return `<ul>${items.map(x => `<li>${billLink(x.bill)}${x.lead ? ' (lead sponsor)' : ''}</li>`).join('')}</ul>`
}

function personBody(p) {
  const front = inFront(p)
  const mine = state.people[p.code]
  const contact = [
    p.phone && `Office: ${esc(p.phone)}`,
    p.email && `Email: <a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`,
    p.scheduler && `Scheduler: ${esc(p.scheduler)}`,
    esc(p.office),
    `<a href="${esc(p.form)}">Official contact form</a>`,
    `<a href="${esc(p.profile)}">Statehouse profile</a>`,
    `<a href="#map/${p.id}">Show their district on the map</a>`,
  ].filter(Boolean)
  return `<div class="body"><div>
<h4>Contact</h4><ul>${contact.map(c => `<li>${c}</li>`).join('')}</ul>
<h4>Committees</h4>${p.committees.length || p.ai_role ? `<ul>${p.committees.map(c => `<li>${esc(c.name)}${c.role ? ` (${esc(c.role.toLowerCase())})` : ''}</li>`).join('')}${p.ai_role ? `<li><span class="flag">${esc(p.ai_role)}</span> as of November 2026</li>` : ''}</ul>` : '<p>None listed.</p>'}
${p.ai_past ? `<p>Last session: ${esc(p.ai_past)}. The 2027 subcommittees haven't been announced.</p>` : ''}
<h4>2027 bills they sponsor</h4>${p.sponsored.length ? sponsorList(p.sponsored) : '<p>None on this list.</p>'}
<h4>Bills they sponsored last session</h4>${p.past.length ? sponsorList(p.past) : '<p>None on this list.</p>'}
${front.length ? `<h4>Bills in front of their committees</h4><ul>${front.map(b => `<li>${billLink(b.bill)}</li>`).join('')}</ul>` : ''}
</div><form class="form" data-notes="${p.code}">
<div class="wide"><button type="button" class="btn" data-toggle="${p.code}" aria-pressed="${!!mine}">${mine ? 'Remove from my list' : 'Add to my list'}</button></div>
<label>Status<select name="status">${STATUSES.map(s => `<option${mine?.status === s ? ' selected' : ''}>${s}</option>`).join('')}</select></label>
<label>Meeting date<input type="date" name="date" value="${esc(mine?.date)}"></label>
<label class="wide">Next step<input name="next" maxlength="300" value="${esc(mine?.next)}"></label>
<label class="wide">Notes<textarea name="notes">${esc(mine?.notes)}</textarea></label>
<p class="saved wide" aria-live="polite">Saves as you type, in this browser only.</p>
</form></div>`
}

const inPlace = (p, w) => !w || (w === 'furman' ? p.area === 'furman' : w === 'greenville' ? p.greenville :
  w === 'near' ? ['furman', 'near'].includes(p.area) : p.within20)

function groups(list, how, committee) {
  const by = (keys, test) => keys.map(([k, label]) => [label, list.filter(p => test(p, k))])
  if (how === 'area') return by(AREAS, (p, k) => p.area === k)
  if (how === 'chamber') return by([['Senate', 'Senate'], ['House', 'House']], (p, k) => p.chamber === k).map(([l, ps]) => [l, ps.sort((a, b) => a.district - b.district)])
  if (how === 'party') return by([['Democrat', 'Democrats'], ['Republican', 'Republicans']], (p, k) => p.party === k)
  if (how === 'county') return by([...new Set(list.flatMap(counties))].sort().map(c => [c, `${c} County`]), (p, k) => counties(p).includes(k))
  if (how === 'committee') {
    const names = committees().filter(c => !committee || c.key === committee)
    const out = names.map(c => [c.label, list.filter(p => p.chamber === c.chamber && p.committees.some(x => x.name === c.name))
      .sort((a, b) => leads(b, c.name) - leads(a, c.name)), c.bills])
    return committee ? out : [...out, ['No committees listed', list.filter(p => !p.committees.length)]]
  }
  return [['A to Z', list]]
}
const leads = (p, name) => p.committees.some(c => c.name === name && c.role === 'Chair') ? 1 : 0

function committees() {
  const seen = new Map()
  for (const p of data.people) for (const c of p.committees) {
    const key = `${p.chamber}|${c.name}`
    if (!seen.has(key)) seen.set(key, { key, chamber: p.chamber, name: c.name, label: `${p.chamber} ${c.name}`, bills: data.bills.filter(b => b.chamber === p.chamber && b.committee === c.name).length })
  }
  return [...seen.values()].sort((a, b) => b.bills - a.bills || a.label.localeCompare(b.label))
}

function drawPeople() {
  const f = Object.fromEntries(new FormData($('people-filters')))
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  const list = data.people.filter(p => words.every(w => p.hay.includes(w)) && inPlace(p, f.where) &&
    (!f.chamber || p.chamber === f.chamber) && (!f.party || p.party === f.party) &&
    (!f.committee || p.committees.some(c => `${p.chamber}|${c.name}` === f.committee)) &&
    (!f.ai || (f.ai === 'committee' ? onAI(p) : f.ai === 'sponsor' ? p.sponsored.length : p.past.length)))
  $('people-count').textContent = list.length ? plural(list.length, 'legislator') : 'No one matches. Try fewer filters.'
  $('people-clear').hidden = !Object.entries(f).some(([k, v]) => v && k !== 'group')
  $('people-list').innerHTML = groups(list, f.group, f.committee).filter(g => g[1].length).map(([label, ps, n]) =>
    `<section class="group"><h3>${esc(label)} <span>${plural(ps.length, 'member')}${n ? `, ${plural(n, 'bill')} from this list` : ''}</span></h3>${ps.map(personRow).join('')}</section>`).join('')
}

/* Laws and bills */

function billRow(b) {
  return `<details data-bill="${b.key}"><summary>
<div class="law"><b><span class="num" style="display:inline">${esc(b.bill)}</span>${esc(b.name)}</b><span>${esc(b.topic)}</span></div>
<div><span>${esc(b.kind === 'now' ? `${b.stage}: ${b.chamber} ${b.committee}` : b.outcome)}</span>${state.bills[b.key] ? '<span><b>Has notes</b></span>' : ''}</div>
</summary></details>`
}

function billBody(b) {
  const names = b.sponsors.map(s => s.id ? `<a href="#${s.id}">${esc(s.name)}</a>` : `<span>${esc(s.name)}</span>`)
  const facts = b.kind === 'now'
    ? [`Latest action: ${esc(b.last_action)}`, `Prefiled: ${nice(b.prefiled)}`, b.last_session && `Last session: ${esc(b.last_session)}`]
    : [`Outcome: ${esc(b.outcome)}`, b.refiled && `2027 version: ${esc(b.refiled)}`]
  return `<div class="body"><div>
<h4>What it does</h4><p>${esc(b.what)}</p>
${b.miss?.length ? `<div class="miss"><h4>Easy to miss</h4><ul>${b.miss.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
<ul>${facts.filter(Boolean).map(x => `<li>${x}</li>`).join('')}${b.text_url ? `<li><a href="${esc(b.text_url)}">Read the bill text</a></li>` : ''}<li><a href="${esc(b.status_url)}">Official status page</a></li>${b.kind === 'now' ? `<li><a href="#map/${b.key}">Show who's on its committee on the map</a></li>` : ''}</ul>
</div><div>
<h4>${plural(names.length, 'sponsor')}</h4><p class="chips">${names.join('')}</p>
<form class="form" data-billnotes="${b.key}"><label class="wide">Notes<textarea name="notes">${esc(state.bills[b.key])}</textarea></label>
<p class="saved wide" aria-live="polite">Saves as you type, in this browser only.</p></form>
</div></div>`
}

function drawLaws() {
  const f = Object.fromEntries(new FormData($('laws-filters')))
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  const list = [...bills.values()].filter(b => words.every(w => b.hay.includes(w)) && (!f.kind || b.kind === f.kind) &&
    (!f.topic || b.topic === f.topic) && (!f.chamber || b.chamber === f.chamber) &&
    (!f.committee || `${b.chamber}|${b.committee}` === f.committee))
  $('laws-count').textContent = list.length ? plural(list.length, 'entry').replace('entrys', 'entries') : 'Nothing matches. Try fewer filters.'
  $('laws-clear').hidden = !Object.values(f).some(Boolean)
  $('laws-list').innerHTML = [['law', 'Already law'], ['now', 'Filed for 2027–28'], ['dead', "Didn't pass last session"]].map(([k, label]) => {
    const here = list.filter(b => b.kind === k)
    return here.length ? `<section class="group"><h3>${label} <span>${here.length}</span></h3>${here.map(billRow).join('')}</section>` : ''
  }).join('')
}

/* My work */

function drawWork() {
  const mine = data.people.filter(p => state.people[p.code])
  $('pipeline').innerHTML = mine.length ? STATUSES.map(s => {
    const here = mine.filter(p => state.people[p.code].status === s)
      .sort((a, b) => (state.people[a.code].date || '9999').localeCompare(state.people[b.code].date || '9999'))
    return here.length ? `<section class="group"><h3>${s} <span>${here.length}</span></h3>${here.map(p => {
      const m = state.people[p.code]
      return `<div class="row"><div><a href="#${p.id}">${esc(p.name)}</a><span>${seat(p)}${m.date ? `, ${nice(m.date)}` : ''}</span></div>
<select data-status="${p.code}" aria-label="Status for ${esc(p.name)}">${STATUSES.map(x => `<option${x === s ? ' selected' : ''}>${x}</option>`).join('')}</select>
<div>${esc(m.next) || '<span>No next step yet</span>'}</div></div>`
    }).join('')}</section>` : ''
  }).join('') : `<div class="empty"><p>No one is on your list yet. Start with the two legislators who represent Furman, or open Legislators and choose "Add to my list" on anyone.</p><button type="button" class="btn" id="starter">Add Furman's two legislators</button></div>`
  const order = state.tasks.map((t, i) => [t, i]).sort(([a], [b]) => a.done - b.done || (a.due || '9999').localeCompare(b.due || '9999'))
  $('tasks').innerHTML = order.map(([t, i]) => `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-task="${i}"${t.done ? ' checked' : ''}><span>${esc(t.text)}${t.due ? `<small>Due ${nice(t.due)}</small>` : ''}</span></label><button type="button" data-remove="${i}" aria-label="Delete task: ${esc(t.text)}">Delete</button></li>`).join('')
}

/* Moving around */

const draw = { work: drawWork, map: drawMap, people: drawPeople, laws: drawLaws }

function show(view) {
  for (const v of Object.keys(draw)) $(`view-${v}`).hidden = v !== view
  for (const a of document.querySelectorAll('nav a')) a.hash === `#${view}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  draw[view]()
}

function openRow(view, selector) {
  $(`${view}-filters`).reset()
  show(view)
  const row = document.querySelector(selector)
  row.open = true
  row.scrollIntoView({ block: 'start' })
  row.querySelector('summary').focus({ preventScroll: true })
}

function route() {
  const id = location.hash.slice(1)
  const spot = id.startsWith('map/') && id.slice(4)
  if (people.has(spot) || [...bills.values()].some(b => b.kind === 'now' && b.key === spot)) openMap(spot)
  else if (people.has(id)) openRow('people', `#people-list [data-person="${id}"]`)
  else if ([...bills.values()].some(b => b.key === id)) openRow('laws', `[data-bill="${id}"]`)
  else show(draw[id] ? id : 'work')
}

document.addEventListener('toggle', e => {
  const d = e.target
  if (!d.open || d.querySelector('.body')) return
  if (d.dataset.person) d.insertAdjacentHTML('beforeend', personBody(people.get(d.dataset.person)))
  if (d.dataset.bill) d.insertAdjacentHTML('beforeend', billBody([...bills.values()].find(b => b.key === d.dataset.bill)))
}, true)

function setPressed(form, on) {
  const b = form.querySelector('[data-toggle]')
  b.setAttribute('aria-pressed', on)
  b.textContent = on ? 'Remove from my list' : 'Add to my list'
}

document.addEventListener('input', e => {
  const form = e.target.closest('form')
  if (form?.dataset.notes) {
    state.people[form.dataset.notes] = Object.fromEntries(new FormData(form))
    setPressed(form, true)
  } else if (form?.dataset.billnotes) {
    const v = e.target.value
    if (v.trim()) state.bills[form.dataset.billnotes] = v
    else delete state.bills[form.dataset.billnotes]
  } else return
  if (save()) form.querySelector('.saved').textContent = 'Saved in this browser.'
})

document.addEventListener('change', e => {
  const { status, task } = e.target.dataset
  if (status) state.people[status].status = e.target.value
  else if (task) state.tasks[task].done = e.target.checked
  else return
  save()
  drawWork()
})

document.addEventListener('click', e => {
  const b = e.target.closest('button')
  if (!b) return
  if (b.dataset.toggle) {
    const code = b.dataset.toggle, form = b.closest('form'), mine = state.people[code]
    if (mine) {
      if ((mine.notes || mine.next || mine.date) && !confirm('Remove them and delete your notes on them?')) return
      delete state.people[code]
      form.reset()
      for (const x of form.querySelectorAll('input, textarea')) x.value = ''
      form.elements.status.value = STATUSES[0]
    } else state.people[code] = Object.fromEntries(new FormData(form))
    setPressed(form, !mine)
    save()
  } else if (b.dataset.remove) {
    state.tasks.splice(b.dataset.remove, 1)
    save()
    drawWork()
  } else if (b.id === 'starter') {
    for (const p of data.people.filter(p => p.area === 'furman')) state.people[p.code] = { status: STATUSES[0], date: '', next: '', notes: '' }
    save()
    drawWork()
  } else if (b.id === 'people-clear' || b.id === 'laws-clear') {
    const view = b.id.split('-')[0], form = $(`${view}-filters`), group = form.elements.group?.value
    form.reset()
    if (group) form.elements.group.value = group
    draw[view]()
    form.elements.q.focus()
  }
})

$('task-form').addEventListener('submit', e => {
  e.preventDefault()
  const text = $('task-text').value.trim()
  if (!text) return
  state.tasks.push({ text, due: $('task-due').value, done: false })
  save()
  e.target.reset()
  drawWork()
  $('task-text').focus()
})

$('export').addEventListener('click', () => {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([JSON.stringify(state, null, 1)], { type: 'application/json' }))
  a.download = `sc-ai-hub-backup-${new Date().toLocaleDateString('en-CA')}.json`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
})

$('import').addEventListener('change', async e => {
  const file = e.target.files[0]
  e.target.value = ''
  if (!file) return
  let raw
  try { raw = JSON.parse(await file.text()) } catch { raw = null }
  if (!raw?.people || !Array.isArray(raw.tasks)) return warn("That file isn't a backup from this page, so nothing changed.")
  const has = Object.keys(state.people).length + state.tasks.length + Object.keys(state.bills).length
  if (has && !confirm('Replace the notes and tasks in this browser with the backup?')) return
  state = clean(raw)
  save()
  drawWork()
})

for (const v of ['people', 'laws']) {
  $(`${v}-filters`).addEventListener('input', () => draw[v]())
  $(`${v}-filters`).addEventListener('submit', e => e.preventDefault())
}
window.addEventListener('storage', e => {
  if (e.key !== KEY) return
  state = load()
  if (!$('view-work').hidden) drawWork()
})

async function start() {
  try {
    const r = await fetch('data.json')
    if (!r.ok) throw new Error(r.status)
    data = await r.json()
  } catch {
    return warn("The legislator and bill data didn't load. Check your connection and reload the page.")
  }
  const all = [...data.bills.map(b => ({ ...b, kind: 'now', key: slug(b.bill) })),
    ...data.past.map(b => ({ ...b, kind: b.outcome.startsWith('Became law') ? 'law' : 'dead', key: 'old-' + slug(b.bill), chamber: b.bill[0] === 'S' ? 'Senate' : 'House' }))]
  bills = new Map(all.map(b => [b.bill, b]))
  for (const b of all) b.hay = [b.bill, slug(b.bill), b.name, b.what, b.topic, b.committee, b.outcome, ...(b.miss || []), ...b.sponsors.map(s => s.name)].join(' ').toLowerCase()
  for (const p of data.people) {
    p.hay = [p.name, p.party, p.chamber, `district ${p.district}`, p.id, p.home, p.counties, p.ai_role, p.ai_past, ...p.committees.map(c => c.name),
      ...[...p.sponsored, ...p.past].flatMap(x => [x.bill, slug(x.bill)])].join(' ').toLowerCase()
  }
  people = new Map(data.people.map(p => [p.id, p]))
  const options = cs => cs.map(c => `<option value="${esc(c.key)}">${esc(c.label)}</option>`).join('')
  document.querySelector('#people-filters [name=committee]').insertAdjacentHTML('beforeend', options(committees()))
  document.querySelector('#laws-filters [name=committee]').insertAdjacentHTML('beforeend', options(committees().filter(c => c.bills)))
  document.querySelector('#laws-filters [name=topic]').insertAdjacentHTML('beforeend', [...new Set(all.map(b => b.topic))].sort().map(t => `<option>${esc(t)}</option>`).join(''))
  $('people-note').textContent = 'Distance means part of the district lies within that range of campus.'
  $('dates').textContent = `Legislators checked ${nice(data.members_checked)}. Bill status checked ${nice(data.bills_checked)}.`
  setUpMap()
  window.addEventListener('hashchange', route)
  route()
}
start()
