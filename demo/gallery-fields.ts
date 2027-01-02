import { isPieceChoice } from '../src/house/look'
import { type Exhibit, fieldsOf, type Settings } from './gallery-stock'

type Field = ReturnType<typeof fieldsOf>[number]
const title = (name: string) =>
  name.charAt(0).toUpperCase() + name.slice(1).replace(/[A-Z]/g, (letter) => ' ' + letter.toLowerCase())

function row(field: Field, change: (value: Field['value']) => void) {
  const box = document.createElement('div')
  box.className = 'field'
  const label = document.createElement('label')
  label.textContent = title(field.name)
  const value = document.createElement('div')
  value.className = 'value'
  const reset = document.createElement('button')
  reset.textContent = '↺'
  reset.title = 'Reset ' + label.textContent
  reset.setAttribute('aria-label', reset.title)
  box.append(label, value, reset)
  const input = document.createElement('input')
  const select = document.createElement('select')
  const output = document.createElement('output')
  const main = field.kind === 'choice' ? select : input
  main.name = field.name
  main.id = label.htmlFor = 'field-' + field.name
  if (field.kind === 'number') {
    input.type = 'range'
    input.min = String(field.min)
    input.max = String(field.max)
    input.step = String(field.step)
    output.htmlFor.add(main.id)
    value.append(output)
    box.append(input)
  } else if (field.kind === 'switch') {
    input.type = 'checkbox'
    input.setAttribute('role', 'switch')
    value.append(input)
  } else {
    if (field.kind === 'choice') {
      for (const choice of field.options!)
        if (!field.color || !choice.startsWith('#')) select.add(new Option(choice, choice))
      if (field.color || field.means === 'piece') select.add(new Option('Custom', ''))
      value.append(select)
    }
    if (field.means === 'piece') {
      input.type = 'text'
      input.placeholder = 'vase or {"vase":3,"books":1}'
      input.setAttribute('aria-label', label.textContent + ' custom')
      value.append(input)
    }
    if (field.color || field.kind === 'color') {
      input.type = 'color'
      input.setAttribute('aria-label', label.textContent + ' color')
      const usual = String(field.initial)
      input.value = usual.startsWith('#') ? usual : '#42788d'
      if (field.kind === 'color') value.append(output)
      value.append(input)
    }
  }
  if (field.means) {
    const mark = document.createElement('span')
    mark.className = 'means'
    mark.textContent = field.means
    label.append(' ', mark)
  }
  if (field.description || field.name === 'slope') {
    const description = document.createElement('small')
    description.textContent =
      field.description ?? 'Rise 5 m beyond the back of the plot. The street side drops by the same amount.'
    description.id = main.id + '-help'
    main.setAttribute('aria-describedby', description.id)
    box.append(description)
  }
  function show(next: Field['value']) {
    reset.disabled = next === field.initial
    const text = typeof next === 'object' ? JSON.stringify(next) : String(next)
    if (input.type === 'checkbox') input.checked = Boolean(next)
    else if (input.type === 'range') {
      input.value = text
      output.value = text + field.unit
      input.setAttribute('aria-valuetext', output.value)
    } else if (field.means === 'piece') {
      const listed = typeof next === 'string' && field.options!.includes(next)
      select.value = listed ? next : ''
      input.value = listed ? '' : text
      output.value = text
    } else {
      const custom = text.startsWith('#')
      if (custom) input.value = text
      select.value = custom && field.color ? '' : text
      output.value = text
    }
  }
  function update(next: Field['value']) {
    show(next)
    change(next)
  }
  input.oninput = () => {
    if (field.means === 'piece') {
      const raw = input.value.trim()
      if (!raw) return
      if (raw.startsWith('[') || raw.startsWith('{')) {
        try {
          const parsed: unknown = JSON.parse(raw)
          if (isPieceChoice(parsed)) update(parsed)
        } catch {
          // Wait for valid JSON while typing.
        }
      } else update(raw)
      return
    }
    update(input.type === 'checkbox' ? input.checked : input.type === 'range' ? input.valueAsNumber : input.value)
  }
  select.oninput = () => {
    if (select.value) update(select.value)
    else if (field.means === 'piece') input.focus()
    else update(input.value)
  }
  reset.onclick = () => {
    update(field.initial!)
    main.focus()
  }
  show(field.value)
  return box
}

export function controls(show: Exhibit, settings: Settings, update: () => void) {
  return fieldsOf(show, settings.values).map((field) =>
    row(field, (value) => {
      if (value === field.initial) delete settings.values[field.name]
      else settings.values[field.name] = value as Settings['values'][string]
      update()
    }),
  )
}
