const KEY = 'sc-ai-hub'
const MEETINGS = 'sc-ai-hub-meetings'
const STATUSES = ['To contact', 'Contacted', 'Meeting set', 'Met', 'Follow up', 'Not now']
const AREAS = [
  ['furman', 'Represents Furman'],
  ['near', 'Within 10 miles of Furman'],
  ['greenville', 'Rest of Greenville County'],
  ['around', 'Within 20 miles of Furman'],
  ['else', 'Rest of South Carolina'],
]
const TOPICS = {
  'Surveillance / ALPR': 'License plate readers', 'Consumer / general': 'Consumer protection',
  'Government use / rights': 'Government use & rights', 'Infrastructure / compute': 'Computing rights',
}
const REG_AI = 'Regulations, AI and Cybersecurity'
const $ = id => document.getElementById(id)
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const slug = id => id.replace('.', '')
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`
const nice = iso => new Date(iso + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
const CONTACT_TYPES = ['Committee staff', 'Nonprofit', 'Furman', 'Other']
const QUESTIONS = [
  'Which of these AI bills do you think will actually move?',
  'What are you hearing about AI from people in your district?',
  "Where do you get information on AI now, and what's missing?",
  'When a bill like this reaches you, what would help you or your staff most?',
  'Who else should I be talking to?',
]
const fresh = () => ({ people: {}, bills: {}, tasks: [], meetings: [], contacts: {} })

let data, people, bills, state = load()

function clean(raw) {
  const s = fresh()
  const object = x => x && typeof x === 'object' && !Array.isArray(x)
  if (!object(raw)) return s
  if (object(raw.people)) for (const [k, v] of Object.entries(raw.people)) {
    if (object(v)) s.people[k] = { status: STATUSES.includes(v.status) ? v.status : STATUSES[0], date: String(v.date || ''), next: String(v.next || ''), notes: String(v.notes || '') }
  }
  if (object(raw.contacts)) for (const [k, v] of Object.entries(raw.contacts)) {
    if (!/^contact-[0-9a-f-]+$/.test(k) || !object(v)) continue
    s.contacts[k] = Object.fromEntries(['name', 'role', 'organization', 'type', 'email', 'phone'].map(key => [key, String(v[key] || '')]))
    if (!CONTACT_TYPES.includes(s.contacts[k].type)) s.contacts[k].type = 'Other'
  }
  if (object(raw.bills)) for (const [k, v] of Object.entries(raw.bills)) if (typeof v === 'string' && v) s.bills[k] = v
  if (Array.isArray(raw.tasks)) s.tasks = raw.tasks.filter(object).map(t => ({ text: String(t.text || ''), due: String(t.due || ''), done: !!t.done }))
  if (Array.isArray(raw.meetings)) s.meetings = raw.meetings.filter(object).map(m => ({
    person: String(m.person || ''), date: String(m.date || ''),
    bills: Array.isArray(m.bills) ? m.bills.filter(b => typeof b === 'string') : [],
    answers: QUESTIONS.map((_, i) => String(m.answers?.[i] || '')), notes: String(m.notes || ''),
  }))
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

const tel = p => `tel:${p.phone.replace(/\D/g, '')}`
const seat = p => `${p.party[0]}, ${p.chamber} District ${p.district}`
const onAI = p => !!p.ai_role || p.committees.some(c => c.name === REG_AI)
const inFront = p => data.bills.filter(b => b.chamber === p.chamber && p.committees.some(c => c.name === b.committee))
const billLink = id => {
  const b = bills.get(id)
  return `<a href="#${b.key}"><b>${esc(b.bill)}</b> ${esc(b.name)}</a>`
}

const chairOf = p => p.committees.filter(c => c.role).sort((a, b) => (b.role === 'Chair') - (a.role === 'Chair'))[0]

function reasons(p) {
  const n = inFront(p).length, lead = chairOf(p)
  return [
    p.area === 'furman' && 'Represents Furman',
    onAI(p) && 'On an AI committee',
    p.sponsored.length && `Sponsors ${plural(p.sponsored.length, '2027 bill')}`,
    n && `${plural(n, 'bill')} in front of their committees`,
    p.alum && 'Furman graduate',
    lead && `${lead.role}, ${lead.name}`,
  ].filter(Boolean)
}

function countMore(view) {
  const n = [...document.querySelectorAll(`#${view}-filters .more select`)].filter(s => s.selectedIndex > 0).length
  document.querySelector(`#${view}-filters .more summary span`).textContent = n ? ` (${n} on)` : ''
}

/* Legislators */

function personRow(p, why) {
  const mine = state.people[p.code], [first, ...rest] = why ? [why] : reasons(p), stands = !why && (p.area === 'furman' || onAI(p) || p.sponsored.length)
  return `<details data-person="${p.id}"><summary>
<div><b>${esc(p.name)}</b><span>${seat(p)}</span></div>
<div>${first ? `<${stands ? 'strong' : 'div'}>${esc(first)}</${stands ? 'strong' : 'div'}>${rest.length ? `<span>${esc(rest.join('. '))}</span>` : ''}` : '<span>No bills in front of their committees</span>'}</div>
<div><span>${esc(p.counties)}</span>${mine ? `<span class="mine">Your list: ${esc(mine.status)}</span>` : ''}</div>
</summary></details>`
}

function sponsorList(items) {
  return `<ul>${items.map(x => `<li>${billLink(x.bill)}${x.lead ? ' (lead sponsor)' : ''}</li>`).join('')}</ul>`
}

function personBody(p) {
  const front = inFront(p)
  const mine = state.people[p.code]
  const contact = [
    p.phone && `Office: <a href="${tel(p)}">${esc(p.phone)}</a>`,
    p.email && `Email: <a href="mailto:${esc(p.email)}">${esc(p.email)}</a>`,
    p.scheduler && `Scheduler: ${esc(p.scheduler)}`,
    esc(p.office),
    `<a href="${esc(p.form)}">Official contact form</a>`,
    `<a href="${esc(p.profile)}">Statehouse profile</a>`,
    `<a href="#map/${p.id}">Show their district on the map</a>`,
  ].filter(Boolean)
  return `<div class="body"><div>
<h4>Contact</h4><ul>${contact.map(c => `<li>${c}</li>`).join('')}</ul>
<h4>Committees</h4>${p.committees.length || p.ai_role ? `<ul>${p.committees.map(c => `<li>${esc(c.name)}${c.role ? ` (${esc(c.role.toLowerCase())})` : ''}</li>`).join('')}${p.ai_role ? `<li><b>${esc(p.ai_role)}</b> as of November 2026</li>` : ''}</ul>` : '<p>None listed.</p>'}
${p.ai_past ? `<p>Last session: ${esc(p.ai_past)}. The 2027 subcommittees haven't been announced.</p>` : ''}
<h4>2027 bills they sponsor</h4>${p.sponsored.length ? sponsorList(p.sponsored) : '<p>None on this list.</p>'}
${p.votes?.length ? `<h4>Past votes</h4><ul>${p.votes.map(v => `<li><b>${esc(v.bill)} · ${esc(v.vote)}</b><br>
<a href="${esc(v.url)}">${esc(v.motion)}${v.date ? ` · ${esc(nice(v.date))}` : ''}</a>${v.eligibility ? ` · <a href="${esc(v.eligibility)}">Office history</a>` : ''}</li>`).join('')}</ul>` : ''}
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
  countMore('people')
  $('people-clear').hidden = !Object.entries(f).some(([k, v]) => v && k !== 'group')
  $('people-list').innerHTML = groups(list, f.group, f.committee).filter(g => g[1].length).map(([label, ps, n]) =>
    `<section class="group"><h3>${esc(label)} <span>${plural(ps.length, 'member')}${n ? `, ${plural(n, 'bill')} from this list` : ''}</span></h3>${ps.map(p => personRow(p)).join('')}</section>`).join('')
}

/* Laws and bills */

function billRow(b) {
  return `<details class="bill" data-bill="${b.key}"><summary>
<div class="num">${esc(b.bill)}</div>
<div><b>${esc(b.name)}</b><span>${esc(b.topic)}</span></div>
<div><span>${esc(b.kind === 'now' ? `${b.stage}: ${b.chamber} ${b.committee}` : b.outcome)}</span>${state.bills[b.key] ? '<span class="mine">Has your notes</span>' : ''}</div>
</summary></details>`
}

function billTimeline(b) {
  if (!b.actions?.length) return ''
  const other = b.chamber === 'Senate' ? 'House' : 'Senate'
  const stages = [
    ['Filed', () => true],
    ...[b.chamber, other].flatMap(chamber => [
      [`Introduced in the ${chamber}`, a => a.chamber === chamber && /^Introduced/i.test(a.text)],
      [`Cleared committee in the ${chamber}`, a => a.chamber === chamber && /^(Committee report: Favorable|Recalled from Committee)/i.test(a.text)],
      [`Second reading in the ${chamber}`, a => a.chamber === chamber && /^Read second time/i.test(a.text)],
      [`Passed the ${chamber}`, a => a.chamber === chamber && /^(Read third time|Adopted|Passed)/i.test(a.text)],
    ]),
    ['Ratified', a => /^(Ratifi|R[. ]+\d)/i.test(a.text)],
    ['Became law', a => /^(Act No|Signed by Governor|Became law)/i.test(a.text) || a.chamber === 'Act No'],
  ]
  const done = stages.map(([, test]) => b.actions.findLast(test))
  const last = done.findLastIndex(Boolean)
  const terminal = b.actions.findLast(a => /failed to pass|died|stricken from calendar|veto sustained/i.test(a.text))
  const veto = b.actions.findLast(a => /^Vetoed|veto of governor/i.test(a.text) || a.chamber === 'Vetoed')
  const law = done.at(-1)
  const latest = b.actions.at(-1)
  return `<h4>Bill timeline</h4><p>Latest official action · ${esc(nice(latest.date))} · ${esc(latest.text)}.
<a href="${esc(b.status_url)}">See all actions</a></p>
<ol class="timeline">${stages.map(([label], i) => {
    const state = done[i] ? `Done · ${nice(done[i].date)}` : i <= last ? 'See official actions' :
      terminal && !law ? 'Did not reach this step' : veto && !law ? 'Pending after veto' : i === last + 1 ? 'Current · awaiting this step' : 'Still to come'
    return `<li><b>${esc(label)}</b> · ${esc(state)}</li>`
  }).join('')}</ol>${(terminal || veto) && !law ? `<p>${esc(nice((terminal || veto).date))} · ${esc((terminal || veto).text)}</p>` : ''}
${data.deadlines?.length ? `<details class="plain"><summary>Session dates</summary><ul>${data.deadlines.filter(d => !d.chamber || d.chamber === b.chamber).map(d =>
  `<li>${esc(nice(d.date))} · <a href="${esc(d.url)}">${esc(d.label)}</a></li>`).join('')}</ul></details>` : ''}`
}

function billBody(b) {
  const hearing = b.kind === 'now' && upcomingHearings().find(h => h.bills.includes(b.bill))
  const names = b.sponsors.map(s => s.id ? `<a href="#${s.id}">${esc(s.name)}</a>` : `<span>${esc(s.name)}</span>`)
  const facts = b.kind === 'now'
    ? [`Latest action: ${esc(b.last_action)}`, `Prefiled: ${nice(b.prefiled)}`, b.last_session && `Last session: ${esc(b.last_session)}`]
    : [`Outcome: ${esc(b.outcome)}`, b.refiled && `2027 version: ${esc(b.refiled)}`]
  return `<div class="body"><div>
${hearing ? `<h4>Next hearing</h4><p>${hearingLine(hearing)}</p>` : ''}
${b.kind === 'now' ? billTimeline(b) : ''}
<h4>What it does</h4><p>${esc(b.what)}</p>
${data.other_states?.[b.topic] ? `<p><a href="#states-${esc(topicKey(b.topic))}">What other states did on this topic</a></p>` : ''}
${b.questions?.length ? `<h4>Questions to ask</h4><ul>${b.questions.map(q =>
  `<li>${esc(q.question)} <a href="${esc(b.text_url + (q.anchor ? "#" + q.anchor : ""))}">${esc(q.section)}</a></li>`).join('')}</ul>` : ''}
${Object.hasOwn(b, 'fiscal') ? `<h4>Official cost estimate</h4><p>${b.fiscal ?
  `<a href="${esc(b.fiscal.url)}">Fiscal impact statement · ${esc(nice(b.fiscal.date))}</a>` : 'No official cost estimate yet.'}</p>` : ''}
${b.amendments?.length ? `<h4>What changed in the text</h4><ul>${b.amendments.map(a =>
  `<li>${esc(a.note)} · <a href="${esc(a.before)}">Earlier text</a> · <a href="${esc(a.after)}">Amended text</a></li>`).join('')}</ul>` : ''}
${b.miss?.length ? `<div class="miss"><h4>Easy to miss</h4><ul>${b.miss.map(m => `<li>${esc(m)}</li>`).join('')}</ul></div>` : ''}
<ul>${facts.filter(Boolean).map(x => `<li>${x}</li>`).join('')}${b.text_url ? `<li><a href="${esc(b.text_url)}">Read the bill text</a></li>` : ''}<li><a href="${esc(b.status_url)}">Official status page</a></li>${b.kind === 'now' ? `<li><a href="#map/${b.key}">Show who's on its committee on the map</a></li>` : ''}</ul>
</div><div>
<h4>${plural(names.length, 'sponsor')}</h4><p class="chips">${names.join('')}</p>
<form class="form" data-billnotes="${b.key}"><label class="wide">Notes<textarea name="notes">${esc(state.bills[b.key])}</textarea></label>
<p class="saved wide" aria-live="polite">Saves as you type, in this browser only.</p></form>
</div></div>`
}

function drawChanges(id, list) {
  const end = today(), start = new Date(end + 'T12:00')
  start.setDate(start.getDate() - 6)
  const from = start.toLocaleDateString('en-CA')
  const changes = (data.changes || []).filter(c => from <= c.date && c.date <= end && list.has(c.bill))
  $(id).innerHTML = `<section class="group"><h3>What changed this week</h3>
${changes.length ? `<ul>${changes.map(c => `<li>${esc(nice(c.date))} · ${billLink(c.bill)} ·
<a href="${esc(c.url || bills.get(c.bill).status_url)}">${esc(c.text)}</a></li>`).join('')}</ul>` : '<p>No changes recorded this week.</p>'}
<p class="quiet">${data.changes_checked ? `Checked ${esc(nice(data.changes_checked))}.` : 'Check date unavailable.'}</p></section>`
}

function upcomingHearings() {
  return (data.hearings || []).filter(h => h.date >= today())
}

function hearingLine(h) {
  return `<a href="${esc(h.url)}">${esc(h.committee)}</a> · ${esc(nice(h.date))} · ${esc(h.time)} · ${esc(h.room)}`
}

function drawHearings() {
  const list = upcomingHearings()
  $('bill-hearings').innerHTML = `<section class="group"><h3>Hearing calendar</h3>
${list.length ? `<ul>${list.map(h => `<li>${hearingLine(h)} · ${h.bills.map(billLink).join(', ')}</li>`).join('')}</ul>` : '<p>No upcoming hearings for tracked bills are listed.</p>'}
<p class="quiet">${data.hearings_checked ? `Checked ${esc(nice(data.hearings_checked))}. ` : ''}Confirm on the official <a href="https://www.scstatehouse.gov/meetings.php?chamber=H">House</a> or <a href="https://www.scstatehouse.gov/meetings.php?chamber=S">Senate</a> schedule. Meetings can move.</p></section>`
}

function drawLocal() {
  $('local-issues').innerHTML = (data.local || []).map(issue => `<section class="group"><h3>Local issues</h3>
<h4>${esc(issue.name)}</h4><p>${esc(issue.status)} ${esc(issue.summary)}</p>
<p class="quiet">Checked ${esc(nice(issue.checked))}. ${issue.sources.map(s => `<a href="${esc(s.url)}">${esc(s.label)}</a>`).join(' · ')}</p>
<details class="plain"><summary>Related ${esc(issue.topic.toLowerCase())} bills</summary>
<ul>${data.bills.filter(b => b.topic === issue.topic).map(b => `<li>${billLink(b.bill)}</li>`).join('')}</ul></details></section>`).join('')
}

const topicKey = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-')

function drawStates() {
  const topics = Object.entries(data.other_states || {})
  $('other-states').innerHTML = topics.length ? `<section class="group"><h3>What other states did</h3>
${topics.map(([topic, records]) => `<section class="group" id="states-${esc(topicKey(topic))}" tabindex="-1"><h3>${esc(topic)}</h3>
<ul>${records.map(r => `<li><h4><a href="${esc(r.url)}">${esc(r.name)}</a></h4><p>${esc(r.summary)}</p>
<p class="quiet">${esc(r.status)}. Effective ${esc(r.effective.replace(/\.$/, ''))}. Checked ${esc(nice(r.checked))}.</p></li>`).join('')}</ul></section>`).join('')}</section>` : ''
}

function drawLaws() {
  drawStates()
  drawLocal()
  drawHearings()
  drawChanges('bill-changes', new Set(data.bills.map(b => b.bill)))
  const f = Object.fromEntries(new FormData($('laws-filters')))
  const words = f.q.toLowerCase().split(/\s+/).filter(Boolean)
  const list = [...bills.values()].filter(b => words.every(w => b.hay.includes(w)) && (!f.kind || b.kind === f.kind) &&
    (!f.topic || b.topic === f.topic) && (!f.chamber || b.chamber === f.chamber) &&
    (!f.committee || `${b.chamber}|${b.committee}` === f.committee))
  $('laws-count').textContent = list.length ? plural(list.length, 'entry').replace('entrys', 'entries') : 'Nothing matches. Try fewer filters.'
  countMore('laws')
  $('laws-clear').hidden = !Object.values(f).some(Boolean)
  $('laws-list').innerHTML = [['now', 'Filed for 2027–28'], ['law', 'Already law'], ['dead', "Didn't pass last session"]].map(([k, label]) => {
    const here = list.filter(b => b.kind === k)
    return here.length ? `<section class="group"><h3>${label} <span>${here.length}</span></h3>${here.map(billRow).join('')}</section>` : ''
  }).join('')
}

/* Meetings */

const today = () => new Date().toLocaleDateString('en-CA')
const privateContacts = () => Object.entries(state.contacts).map(([code, c]) => ({ ...c, code, contact: true }))
const meetingPeople = () => [...data.people, ...privateContacts()]
const contactLabel = p => [p.role, p.organization, p.type].filter(Boolean).join(' · ')
const meetingName = code => meetingPeople().find(p => p.code === code)?.name || 'Person not selected'

function drawAnswers() {
  const filter = $('hearing-filter').value
  const logs = state.meetings.filter(m => !filter || m.bills.includes(filter))
    .sort((a, b) => b.date.localeCompare(a.date))
  $('meeting-answers').innerHTML = QUESTIONS.map((q, i) => {
    const answers = logs.filter(m => m.answers[i].trim())
    return answers.length ? `<section class="group"><h3>${esc(q)}</h3><ul>${answers.map(m =>
      `<li><b>${esc(meetingName(m.person))}</b>${m.date ? ` · ${esc(nice(m.date))}` : ''}<p>${esc(m.answers[i])}</p></li>`).join('')}</ul></section>` : ''
  }).join('') || '<p class="quiet">No answers for this selection yet.</p>'
}

function drawMeetingLog(open = -1) {
  const select = $('hearing-filter'), filter = select.value
  const choices = [...bills.values()]
  select.innerHTML = '<option value="">All bills</option>' + choices.map(b => `<option value="${esc(b.bill)}">${esc(b.bill)} ${esc(b.name)}</option>`).join('')
  select.value = choices.some(b => b.bill === filter) ? filter : ''
  $('meeting-entries').innerHTML = state.meetings.map((m, i) => `<details data-meeting="${i}"${i === open ? ' open' : ''}>
<summary><div><b>${esc(meetingName(m.person))}</b><span>${m.date ? esc(nice(m.date)) : 'Date not set'}</span></div></summary>
<form class="form private-form">
<label>Date<input type="date" name="date" value="${esc(m.date)}"></label>
<label>Who<select name="person"><option value="">Choose a person</option>${meetingPeople().map(p => `<option value="${esc(p.code)}"${m.person === p.code ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
<details class="plain wide"><summary>Bills discussed</summary><div class="meeting-bills">${choices.map(b => `<label><input type="checkbox" name="bills" value="${esc(b.bill)}"${m.bills.includes(b.bill) ? ' checked' : ''}>${esc(b.bill)} ${esc(b.name)}</label>`).join('')}</div></details>
${QUESTIONS.map((q, j) => `<label class="wide">${esc(q)}<textarea name="answer${j}">${esc(m.answers[j])}</textarea></label>`).join('')}
<label class="wide">Other notes<textarea name="notes">${esc(m.notes)}</textarea></label>
<p class="saved wide" aria-live="polite">Saves as you type, in this browser only.</p>
<button type="button" data-delete-meeting>Delete meeting</button>
</form></details>`).reverse().join('') || '<p class="quiet">No meetings logged yet.</p>'
  drawAnswers()
}

$('add-meeting').addEventListener('click', () => {
  const i = state.meetings.push({ person: '', date: today(), bills: [], answers: QUESTIONS.map(() => ''), notes: '' }) - 1
  save()
  drawMeetingLog(i)
  document.querySelector(`[data-meeting="${i}"] [name=person]`).focus()
})
$('hearing-filter').addEventListener('change', drawAnswers)
$('meeting-entries').addEventListener('submit', e => e.preventDefault())
$('meeting-entries').addEventListener('input', e => {
  const form = e.target.form, row = form.closest('[data-meeting]')
  const f = new FormData(form), m = state.meetings[row.dataset.meeting]
  m.person = f.get('person')
  m.date = f.get('date')
  m.bills = f.getAll('bills')
  m.answers = QUESTIONS.map((_, i) => f.get(`answer${i}`))
  m.notes = f.get('notes')
  row.querySelector('summary b').textContent = meetingName(m.person)
  row.querySelector('summary span').textContent = m.date ? nice(m.date) : 'Date not set'
  if (save()) form.querySelector('.saved').textContent = 'Saved in this browser.'
  drawAnswers()
})
$('meeting-entries').addEventListener('click', e => {
  const button = e.target.closest('[data-delete-meeting]')
  if (!button || !confirm('Delete this meeting log?')) return
  state.meetings.splice(Number(button.closest('[data-meeting]').dataset.meeting), 1)
  save()
  drawMeetingLog()
  $('add-meeting').focus()
})

const rank = (a, b) => (b.area === 'furman') - (a.area === 'furman') ||
  !!(onAI(b) || b.sponsored.length) - !!(onAI(a) || a.sponsored.length) || inFront(b).length - inFront(a).length || a.last.localeCompare(b.last)

function whoIsNext() {
  const mine = p => state.people[p.code]
  const meeting = meetingPeople().filter(p => mine(p)?.status === 'Meeting set' && mine(p).date >= today())
    .sort((a, b) => mine(a).date.localeCompare(mine(b).date))[0]
  const queue = data.people.filter(p => mine(p) ? mine(p).status === STATUSES[0] : p.greenville).sort(rank)
  return { meeting, queue: meeting ? queue : queue.slice(1), p: meeting || queue[0] }
}

function drawNext({ meeting, p }) {
  if (!p) return $('next').replaceChildren()
  if (p.contact) {
    $('next').innerHTML = `<div class="wrap"><div class="say">
<h2>You meet ${esc(p.name || 'this contact')} ${state.people[p.code].date === today() ? 'today' : `on ${esc(nice(state.people[p.code].date))}`}</h2>
<p class="who">${esc(contactLabel(p))}</p>
<div class="actions"><button type="button" class="btn" data-open-contact="${esc(p.code)}">Open your notes</button>
${p.phone ? `<a href="${tel(p)}">Call ${esc(p.phone)}</a>` : ''}
<button type="button" data-mark="Met" data-code="${esc(p.code)}">Mark as met</button></div>
</div></div>`
    return
  }
  const asks = [...new Set([...p.sponsored.map(x => x.bill), ...inFront(p).map(b => b.bill)])]
  const call = p.phone ? `<a class="${meeting ? '' : 'btn'}" href="${tel(p)}">Call ${esc(p.phone)}</a>` : `<a class="${meeting ? '' : 'btn'}" href="${esc(p.form)}">Contact form</a>`
  $('next').innerHTML = `<div class="wrap"><div class="say">
<h2>${meeting ? `You meet ${esc(p.name)} ${state.people[p.code].date === today() ? 'today' : `on ${nice(state.people[p.code].date)}`}` : `Talk to ${esc(p.name)} next`}</h2>
<p class="who">${seat(p)}. ${esc(reasons(p).slice(0, 2).join('. '))}${reasons(p).length ? '.' : ''}</p>
<h3>Ask what would help them on AI this session${asks.length ? ', then about these bills' : ''}</h3>
${asks.length ? `<ul>${asks.slice(0, 3).map(b => `<li>${billLink(b)}</li>`).join('')}</ul>` : '<p>No bill on this list is in front of their committees yet.</p>'}
${asks.length > 3 ? `<p><a href="#${p.id}">See all ${asks.length} bills</a></p>` : ''}
<div class="actions">${meeting ? `<a class="btn" href="#${p.id}">Open your notes</a>${call}<button type="button" data-mark="Met" data-code="${p.code}">Mark as met</button>`
    : `${call}<button type="button" data-mark="Contacted" data-code="${p.code}">Mark as contacted</button><button type="button" data-mark="Not now" data-code="${p.code}">Not now</button>`}</div>
</div></div><figure class="land"><svg id="next-map" role="img" aria-label="${esc(`${p.chamber} District ${p.district} on a map of Greenville County`)}"></svg><figcaption><a href="#map/${p.id}">${p.chamber} District ${p.district}</a></figcaption></figure>`
  drawLand(p)
}

async function drawLand(p) {
  await (loading ??= loadMap())
  const board = $('next-map')
  if (!geo || !board?.clientWidth || !board.getAttribute('aria-label').startsWith(`${p.chamber} District ${p.district} `)) return
  board.replaceChildren()
  svg('path', { class: 'lines', d: Object.values(geo.counties).map(c => c[0]).join('') }, board)
  const home = svg('path', { class: 'home', d: geo.counties.Greenville[0] }, board).getBBox()
  const seatBox = svg('path', { class: 'theirs', d: geo[p.chamber][p.district][0] }, board).getBBox()
  const x = Math.min(home.x, seatBox.x), y = Math.min(home.y, seatBox.y)
  const w = Math.max(home.x + home.width, seatBox.x + seatBox.width) - x, h = Math.max(home.y + home.height, seatBox.y + seatBox.height) - y
  const pad = Math.max(w, h) * .07
  board.setAttribute('viewBox', `${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}`)
  const unit = Math.max((w + pad * 2) / board.clientWidth, (h + pad * 2) / board.clientHeight)
  for (const name of ['Furman', 'Greenville']) {
    const [px, py] = geo.places[name]
    svg('circle', { class: name === 'Furman' ? 'furman' : 'city', cx: px, cy: py, r: (name === 'Furman' ? 6.5 : 3.5) * unit }, board)
    svg('text', { x: px + 12 * unit, y: py, 'font-size': 15 * unit, 'dominant-baseline': 'central' }, board, name)
  }
}

function contactRow(p) {
  const m = state.people[p.code]
  return `<details id="${esc(p.code)}"><summary><div><b>${esc(p.name || 'New contact')}</b><span>${esc(contactLabel(p))}</span></div>
<div><span>${m.date ? esc(nice(m.date)) : ''}</span>${esc(m.next)}</div></summary>
<form class="form private-form" data-contact="${esc(p.code)}">
${[['name', 'Name'], ['role', 'Role'], ['organization', 'Organization'], ['email', 'Email'], ['phone', 'Phone']].map(([key, label]) =>
    `<label>${label}<input name="${key}" type="${key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}" value="${esc(p[key])}"></label>`).join('')}
<label>Type<select name="type">${CONTACT_TYPES.map(t => `<option${t === p.type ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<label>Status<select name="status">${STATUSES.map(t => `<option${t === m.status ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
<label>Meeting date<input name="date" type="date" value="${esc(m.date)}"></label>
<label class="wide">Next step<input name="next" maxlength="300" value="${esc(m.next)}"></label>
<label class="wide">Notes<textarea name="notes">${esc(m.notes)}</textarea></label>
<p class="saved wide" aria-live="polite">Saves as you type, in this browser only.</p>
</form></details>`
}

function openContact(code, field = 'name') {
  const row = $(code)
  row.open = true
  row.querySelector(`[name="${field}"]`).focus()
}

$('pipeline').addEventListener('submit', e => e.preventDefault())
$('pipeline').addEventListener('input', e => {
  const form = e.target.form, code = form?.dataset.contact
  if (!code) return
  const c = state.contacts[code], m = state.people[code], key = e.target.name
  const record = Object.hasOwn(c, key) ? c : m
  record[key] = e.target.value
  if (save()) form.querySelector('.saved').textContent = 'Saved in this browser.'
  if (['name', 'role', 'organization', 'type'].includes(key)) {
    const label = $(code).querySelector('summary')
    label.querySelector('b').textContent = c.name || 'New contact'
    label.querySelector('span').textContent = contactLabel(c)
    drawMeetingLog()
  }
  if (['status', 'date'].includes(key)) {
    drawWork()
    openContact(code, key)
  } else drawNext(whoIsNext())
})

function drawWork() {
  drawMeetingLog()
  const next = whoIsNext()
  drawNext(next)
  $('queue').innerHTML = next.queue.length ? `<h2>${next.meeting ? 'Contact next' : 'After that'}</h2>
<p class="quiet">Greenville County legislators and anyone on your list you haven't contacted. Order: represents Furman, then AI committee members and 2027 sponsors, then most bills in front of their committees.</p>
${next.queue.slice(0, 6).map(p => personRow(p)).join('')}
<button type="button" id="all-greenville">See everyone from Greenville County</button>` : ''
  const mine = meetingPeople().filter(p => state.people[p.code])
  $('pipeline').innerHTML = '<h2>Your list</h2><button type="button" id="add-contact">Add contact</button>' + (mine.length ? STATUSES.map(s => {
    const here = mine.filter(p => state.people[p.code].status === s)
      .sort((a, b) => (state.people[a.code].date || '9999').localeCompare(state.people[b.code].date || '9999'))
    return here.length ? `<section class="group"><h3>${s} <span>${here.length}</span></h3>${here.map(p => {
      if (p.contact) return contactRow(p)
      const m = state.people[p.code]
      return `<div class="row"><div><a href="#${p.id}">${esc(p.name)}</a><span>${seat(p)}${m.date ? `, ${nice(m.date)}` : ''}</span></div>
<select data-status="${p.code}" aria-label="Status for ${esc(p.name)}">${STATUSES.map(x => `<option${x === s ? ' selected' : ''}>${x}</option>`).join('')}</select>
<div>${esc(m.next) || '<span>No next step yet</span>'}</div></div>`
    }).join('')}</section>` : ''
  }).join('') : '<p class="quiet">No one on your list yet.</p>')
  const related = data.people.filter(p => state.people[p.code]).flatMap(p => [...p.sponsored.map(s => s.bill), ...inFront(p).map(b => b.bill)])
  drawChanges('work-changes', new Set(related))
  const order = state.tasks.map((t, i) => [t, i]).sort(([a], [b]) => a.done - b.done || (a.due || '9999').localeCompare(b.due || '9999'))
  $('tasks').innerHTML = order.map(([t, i]) => `<li class="${t.done ? 'done' : ''}"><label><input type="checkbox" data-task="${i}"${t.done ? ' checked' : ''}><span>${esc(t.text)}${t.due ? `<small>Due ${nice(t.due)}</small>` : ''}</span></label><button type="button" data-remove="${i}" aria-label="Delete task: ${esc(t.text)}">Delete</button></li>`).join('')
}

/* Moving around */

const draw = { work: drawWork, map: drawMap, people: drawPeople, laws: drawLaws, glossary: () => {} }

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

function meetingsOn() {
  try { return localStorage.getItem(MEETINGS) === 'on' } catch { return false }
}

function route() {
  const id = location.hash.slice(1)
  if (id === 'mine') {
    try { localStorage.setItem(MEETINGS, 'on') } catch { warn("Your browser isn't letting this page save, so Meetings can't be turned on here.") }
    return location.replace(meetingsOn() ? '#work' : '#map')
  }
  const on = meetingsOn()
  document.querySelector('nav [href="#work"]').hidden = !on
  const spot = id.startsWith('map/') && id.slice(4)
  if (people.has(spot) || [...bills.values()].some(b => b.kind === 'now' && b.key === spot)) openMap(spot)
  else if (id.startsWith('states-') && Object.keys(data.other_states || {}).some(t => `states-${topicKey(t)}` === id)) {
    show('laws')
    $(id).scrollIntoView()
    $(id).focus({ preventScroll: true })
  }
  else if (people.has(id)) openRow('people', `#people-list [data-person="${id}"]`)
  else if ([...bills.values()].some(b => b.key === id)) openRow('laws', `[data-bill="${id}"]`)
  else show(draw[id] && (on || id !== 'work') ? id : on ? 'work' : 'map')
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
  if (b.id === 'add-contact') {
    const code = 'contact-' + crypto.randomUUID()
    state.contacts[code] = { name: '', role: '', organization: '', email: '', phone: '', type: 'Other' }
    state.people[code] = { status: STATUSES[0], date: '', next: '', notes: '' }
    save()
    drawWork()
    openContact(code)
  } else if (b.dataset.openContact) openContact(b.dataset.openContact)
  else if (b.dataset.toggle) {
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
  } else if (b.dataset.mark) {
    const code = b.dataset.code
    state.people[code] = { date: '', next: '', notes: '', ...state.people[code], status: b.dataset.mark }
    save()
    drawWork()
    document.querySelector('#next h2')?.scrollIntoView({ block: 'nearest' })
  } else if (b.id === 'hide-meetings') {
    localStorage.removeItem(MEETINGS)
    location.hash = 'map'
  } else if (b.id === 'all-greenville') {
    $('people-filters').reset()
    $('people-filters').elements.where.value = 'greenville'
    location.hash = 'people'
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
  const has = Object.keys(state.people).length + state.tasks.length + Object.keys(state.bills).length + state.meetings.length + Object.keys(state.contacts).length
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
    const r = await fetch('data.json', { cache: 'no-cache' })
    if (!r.ok) throw new Error(r.status)
    data = await r.json()
  } catch {
    return warn("The legislator and bill data didn't load. Check your connection and reload the page.")
  }
  const all = [...data.bills.map(b => ({ ...b, kind: 'now', key: slug(b.bill) })),
    ...data.past.map(b => ({ ...b, topic: TOPICS[b.topic] || b.topic, kind: b.outcome.startsWith('Became law') ? 'law' : 'dead', key: 'old-' + slug(b.bill), chamber: b.bill[0] === 'S' ? 'Senate' : 'House' }))]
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
  new ResizeObserver(() => { if (!$('view-work').hidden && $('next-map')) drawLand(whoIsNext().p) }).observe($('next'))
  window.addEventListener('hashchange', () => {
    if (draw[location.hash.slice(1)]) scrollTo(0, 0)
    route()
  })
  route()
}
start()
