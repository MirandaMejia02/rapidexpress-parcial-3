import { groups, views } from './views.js';

const $ = (id) => document.getElementById(id);
const controls = {
  navigation: $('navigation'), filters: $('filters'), editor: $('editor'), form: $('edit-form'),
  fields: $('fields'), table: $('table'), status: $('status'), empty: $('empty'), save: $('save')
};
let options = { departamentos: [], zonas: [], rutas: [] };
let activeView;
let loadSequence = 0;
let editState;

function element(tag, content, className) {
  const node = document.createElement(tag);
  if (content !== undefined) node.textContent = content;
  if (className) node.className = className;
  return node;
}

async function api(url, { method = 'GET', body } = {}) {
  const response = await fetch('/api' + url, {
    method,
    ...(body === undefined ? {} : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  if (response.status === 204) return undefined;
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'La solicitud falló.');
  return data;
}

function itemUrl(view, id) { return view.api + '/' + encodeURIComponent(id); }
function readPath(obj, key) { return key.split('.').reduce((value, part) => value?.[part], obj); }
function writePath(obj, path, value) {
  const [head, tail] = path.split('.');
  if (tail) (obj[head] ??= {})[tail] = value;
  else obj[head] = value;
}

function linesFor(source, values) {
  if (Array.isArray(source)) return [...source];
  return (values[source] || []).map((value) => typeof value === 'string'
    ? [value, value]
    : [value._id, value.nombre + ' · ' + value._id]);
}

function field([key, caption, type, source, optional], { rows, filter = false, initial } = {}) {
  const wrapper = element('div', undefined, 'field');
  const label = element('label', caption);
  const control = element(type === 'select' ? 'select' : 'input');
  control.name = key;
  control.id = (filter ? 'filtro-' : 'editar-') + key.replace('.', '-');
  label.htmlFor = control.id;
  wrapper.append(label);
  control.required = !filter && !optional;
  if (type === 'select') {
    control.add(new Option(filter && key === 'disponible' ? 'Disponibles (predeterminado)' :
      filter ? 'Todos' : 'Selecciona una opción', ''));
    const values = linesFor(source, rows || options);
    if (initial !== undefined && initial !== null && !values.some(([value]) => value === String(initial))) {
      values.unshift([String(initial), String(initial)]);
    }
    for (const [value, label] of values) control.add(new Option(label, value));
  } else {
    control.type = type === 'list' ? 'text' : type === 'integer' ? 'number' : type;
    if (type === 'list') {
      const suggestions = element('datalist');
      suggestions.id = 'opciones-' + key.replace('.', '-');
      for (const [value] of linesFor(source, rows || options)) suggestions.append(new Option(value, value));
      control.setAttribute('list', suggestions.id);
      wrapper.append(suggestions);
    }
    if (type === 'number' || type === 'integer') {
      control.min = key === 'paquete.pesoKg' ? '0.001' : ['limite', 'minEntregas'].includes(key) ? '1' : '0';
      control.step = type === 'integer' ? '1' : 'any';
      if (key === 'limite') control.max = '100';
    }
    if (type === 'datetime-local') {
      control.step = 'any';
      if (initial) initial = toLocalDate(initial);
    }
    if (['text', 'tel', 'list'].includes(type)) control.maxLength = 120;
  }
  control.value = initial ?? '';
  wrapper.append(control);
  return wrapper;
}

function toLocalDate(value) {
  const time = new Date(value);
  const local = new Date(time.getTime() - time.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, -1);
}

function action(label, callback, className) {
  const button = element('button', label, className);
  button.type = 'button';
  button.addEventListener('click', callback);
  return button;
}

function renderTable(view, rows) {
  const header = element('tr');
  for (const [, label] of view.columns) {
    const cell = element('th', label);
    cell.scope = 'col';
    header.append(cell);
  }
  if (view.fields) header.append(element('th', 'Acciones'));
  const head = element('thead');
  head.append(header);
  const body = element('tbody');
  for (const row of rows) {
    const tr = element('tr');
    for (const [key, , format] of view.columns) {
      const value = readPath(row, key);
      tr.append(element('td', (format ? format(value) : value) ?? '—'));
    }
    if (view.fields) {
      const cell = element('td', undefined, 'row-actions');
      cell.append(action('Editar', () => openEditor(view, row._id)),
        action('Eliminar', () => removeRow(view, row._id), 'danger'));
      tr.append(cell);
    }
    body.append(tr);
  }
  controls.table.replaceChildren(head, body);
}

function status(message, error = false) {
  controls.status.textContent = message;
  controls.status.classList.toggle('error', error);
}

async function load(view, params = '', doneMessage = '') {
  const request = ++loadSequence;
  controls.empty.hidden = true;
  status('Cargando…');
  try {
    const rows = await api(view.api + (params ? '?' + params : ''));
    if (request !== loadSequence) return;
    renderTable(view, rows);
    status(doneMessage || `${rows.length} ${rows.length === 1 ? 'resultado' : 'resultados'}`);
    controls.empty.hidden = rows.length !== 0;
    controls.empty.textContent = 'No hay registros con estos criterios.';
  } catch (error) {
    if (request !== loadSequence) return;
    renderTable(view, []);
    status(error.message, true);
  }
}

function navigate(key) {
  activeView = views[key];
  $('title').textContent = activeView.title;
  $('description').textContent = activeView.description;
  $('new').hidden = !activeView.fields;
  for (const button of controls.navigation.querySelectorAll('button')) {
    if (button.dataset.view === key) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  controls.filters.hidden = !activeView.filters;
  controls.filters.replaceChildren();
  if (activeView.filters) {
    for (const spec of activeView.filters) controls.filters.append(field(spec, { filter: true }));
    const submit = element('button', 'Buscar', 'primary');
    submit.type = 'submit';
    controls.filters.append(submit, action('Limpiar', () => {
      controls.filters.reset();
      load(activeView);
    }));
  }
  renderTable(activeView, []);
  load(activeView);
}

async function openEditor(view, id) {
  try {
    const [row, lookup] = await Promise.all([
      id ? api(itemUrl(view, id)) : {},
      view === views.envios ? Promise.all([api('/clientes'), api('/repartidores'), api('/opciones')]) : null
    ]);
    if (activeView !== view || controls.editor.open) return;
    const rows = lookup ? { clientes: lookup[0], repartidores: lookup[1], ...lookup[2] } : options;
    const initial = id ? row : { estado: 'pendiente', activo: true, fechaEnvio: new Date().toISOString() };
    editState = { view, id };
    $('editor-title').textContent = (id ? 'Editar ' : 'Nuevo ') + view.singular;
    $('edit-error').textContent = '';
    controls.fields.replaceChildren(...view.fields.map((spec) =>
      field(spec, { rows, initial: readPath(initial, spec[0]) })));
    controls.editor.showModal();
  } catch (error) {
    status(error.message, true);
  }
}

function dataFromForm(view) {
  const data = {};
  const form = new FormData(controls.form);
  for (const [key, , type] of view.fields) {
    let value = form.get(key);
    if (key === 'activo') value = value === 'true';
    else if (type === 'number') value = Number(value);
    else if (type === 'datetime-local') value = value ? new Date(value).toISOString() : null;
    writePath(data, key, value);
  }
  return data;
}

async function removeRow(view, id) {
  if (!window.confirm(`¿Eliminar el registro ${id}?`)) return;
  try {
    await api(itemUrl(view, id), { method: 'DELETE' });
    if (activeView === view) await load(view, '', 'Registro eliminado.');
  } catch (error) {
    if (activeView === view) status(error.message, true);
  }
}

controls.form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { view, id } = editState;
  controls.save.disabled = true;
  $('edit-error').textContent = '';
  try {
    await api(id ? itemUrl(view, id) : view.api, {
      method: id ? 'PATCH' : 'POST', body: dataFromForm(view)
    });
    controls.editor.close();
    await load(view, '', id ? 'Cambios guardados.' : 'Registro creado.');
  } catch (error) {
    $('edit-error').textContent = error.message;
  } finally {
    controls.save.disabled = false;
  }
});
controls.filters.addEventListener('submit', (event) => {
  event.preventDefault();
  const filters = new URLSearchParams();
  for (const [key, value] of new FormData(controls.filters)) if (value !== '') filters.set(key, value);
  load(activeView, filters.toString());
});
$('new').addEventListener('click', () => openEditor(activeView));
for (const key of ['cancel', 'close-editor']) {
  $(key).addEventListener('click', () => { if (!controls.save.disabled) controls.editor.close(); });
}
controls.editor.addEventListener('cancel', (event) => {
  if (controls.save.disabled) event.preventDefault();
});

for (const [label, keys] of groups) {
  const group = element('section', undefined, 'nav-group');
  group.append(element('h2', label));
  for (const key of keys) {
    const button = action(views[key].nav || views[key].title, () => navigate(key));
    button.dataset.view = key;
    group.append(button);
  }
  controls.navigation.append(group);
}
navigate('envios');
api('/opciones').then((result) => {
  options = result;
  for (const [key, , type, source] of activeView.filters || []) {
    if (type !== 'select' || typeof source !== 'string') continue;
    const control = controls.filters.elements.namedItem(key);
    for (const [value, label] of linesFor(source, options)) control.add(new Option(label, value));
  }
}).catch(() => {});
