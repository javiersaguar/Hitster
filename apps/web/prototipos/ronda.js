// Exploración visual aislada: la misma ronda en tres direcciones.
// Nada de aquí se importa desde src/ ni entra en la compilación.

const equipos = [
  { nombre: 'Los Martes', color: '#6ccbff', fichas: 2, cartas: 6 },
  { nombre: 'Cara Dura', color: '#ff9ed2', fichas: 3, cartas: 4 },
  { nombre: 'Sofá Rojo', color: '#5de0bd', fichas: 1, cartas: 7 },
];
const linea = [
  { anio: 1963, titulo: 'Postal de Arena', artista: 'Los Faroles' },
  { anio: 1978, titulo: 'Doble Fondo', artista: 'Marga Rey' },
  { anio: 1984, titulo: 'Neón en la Lluvia', artista: 'Radio Polar' },
  { anio: 1991, titulo: 'Kilómetro Cero', artista: 'Los Invisibles' },
  { anio: 2003, titulo: 'Modo Avión', artista: 'Clara Nadal' },
  { anio: 2016, titulo: 'Casi Verano', artista: 'Luna Park 7' },
];
const otras = {
  'Cara Dura': [1971, 1988, 1999, 2012],
  'Sofá Rojo': [1958, 1969, 1975, 1986, 1994, 2008, 2021],
};

const estado = { hueco: null, oido: 0, sonando: false, confirmado: false };
let audio = null;
let marco = 0;

function textoHueco(i) {
  if (i === 0) return `Antes de ${linea[0].anio}`;
  if (i === linea.length) return `Después de ${linea.at(-1).anio}`;
  return `Entre ${linea[i - 1].anio} y ${linea[i].anio}`;
}

function escuchar() {
  if (estado.sonando) return parar();
  audio ??= new AudioContext();
  const inicio = audio.currentTime;
  const salida = audio.createGain();
  salida.gain.value = 0.16;
  salida.connect(audio.destination);
  const notas = [220, 277.2, 329.6, 440, 329.6, 277.2];
  for (let k = 0; k < 40; k++) {
    const t = inicio + k * 0.25;
    const osc = audio.createOscillator();
    const env = audio.createGain();
    osc.type = 'triangle';
    osc.frequency.value = notas[k % notas.length] * (k % 16 > 7 ? 0.89 : 1);
    env.gain.setValueAtTime(0.0001, t);
    env.gain.exponentialRampToValueAtTime(1, t + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.24);
    osc.connect(env).connect(salida);
    osc.start(t);
    osc.stop(t + 0.25);
  }
  estado.sonando = true;
  const origen = performance.now();
  const avanzar = () => {
    estado.oido = Math.min(10, (performance.now() - origen) / 1000);
    if (estado.oido >= 10) estado.sonando = false;
    pintarProgreso();
    if (estado.sonando) marco = requestAnimationFrame(avanzar);
    else salida.disconnect();
  };
  estado.parar = () => salida.disconnect();
  marco = requestAnimationFrame(avanzar);
  pintarProgreso();
}
function parar() {
  cancelAnimationFrame(marco);
  estado.parar?.();
  estado.sonando = false;
  estado.oido = 0;
  pintarProgreso();
}

function pintarProgreso() {
  document.querySelectorAll('[data-progreso]').forEach((n) => n.style.setProperty('--p', estado.oido / 10));
  document.querySelectorAll('[data-segundo]').forEach((n) => (n.textContent = Math.ceil(10 - estado.oido)));
  document.querySelectorAll('[data-tic]').forEach((n, i) => n.toggleAttribute('data-on', i < estado.oido));
  document.querySelectorAll('[data-sonando]').forEach((n) => n.setAttribute('data-sonando', estado.sonando));
  document.querySelectorAll('[data-rotulo]').forEach((n) => (n.textContent = estado.sonando ? 'Parar' : 'Escuchar'));
}

function pintarHueco() {
  document.querySelectorAll('[data-hueco]').forEach((b) => {
    b.setAttribute('aria-pressed', String(Number(b.dataset.hueco) === estado.hueco));
  });
  document.querySelectorAll('[data-eleccion]').forEach((n) => {
    n.textContent = estado.confirmado
      ? `Posición confirmada: ${textoHueco(estado.hueco).toLowerCase()}`
      : estado.hueco === null
        ? 'Elige un hueco de la línea'
        : textoHueco(estado.hueco);
  });
  document.querySelectorAll('[data-confirmar]').forEach((b) => (b.disabled = estado.hueco === null || estado.confirmado));
}

const hueco = (i, extra = '') =>
  `<button class="hueco" data-hueco="${i}" aria-pressed="false" aria-label="${textoHueco(i)}">${extra}</button>`;
const carta = (c) =>
  `<article class="carta"><b>${c.anio}</b><strong>${c.titulo}</strong><span>${c.artista}</span></article>`;
const campos = () => `
  <div class="campos">
    <label>Artista <input autocomplete="off" /></label>
    <label>Título <input autocomplete="off" /></label>
  </div>`;

/* 1. Mesa: el disco es el botón de escuchar y la línea es un surco estirado. */
const mesa = () => `
  <main class="mesa" style="--equipo:${equipos[0].color}">
    <header>
      <div class="turno"><i></i><p>Turno de <b>${equipos[0].nombre}</b></p></div>
      <ul>${equipos
        .map((e) => `<li style="--equipo:${e.color}"><i></i>${e.nombre}<b>${e.cartas}/10</b><em>${e.fichas}</em></li>`)
        .join('')}</ul>
    </header>
    <section class="plato">
      <button class="disco" data-escuchar data-progreso data-sonando="false">
        <span class="surcos"></span>
        <svg viewBox="0 0 200 200" aria-hidden="true">${Array.from({ length: 10 }, (_, i) => {
          const a = (i * 36 - 90 + 2) * (Math.PI / 180);
          const b = (i * 36 - 90 + 34) * (Math.PI / 180);
          const r = 96;
          const p = (g) => `${100 + r * Math.cos(g)} ${100 + r * Math.sin(g)}`;
          return `<path data-tic d="M${p(a)} A${r} ${r} 0 0 1 ${p(b)}" />`;
        }).join('')}</svg>
        <span class="galleta"><b data-segundo>10</b><span data-rotulo>Escuchar</span></span>
      </button>
      <div class="respuesta">
        <h1>¿De cuándo es esta canción?</h1>
        ${campos()}
        <button class="extra">Escuchar parte icónica <em>1 ficha</em></button>
      </div>
    </section>
    <section class="surco">
      <div class="pista">${linea.map((c, i) => hueco(i) + carta(c)).join('')}${hueco(linea.length)}</div>
    </section>
    <footer><p data-eleccion></p><button class="principal" data-confirmar>Confirmar posición</button></footer>
  </main>`;

/* 2. Estudio: todas las líneas a la vez sobre una regla de años común. */
const x = (anio) => ((anio - 1950) / 76) * 100;
const estudio = () => `
  <main class="estudio" style="--equipo:${equipos[0].color}">
    <div class="transporte">
      <button class="tocar" data-escuchar><span data-rotulo>Escuchar</span></button>
      <div class="vumetro" data-progreso>${Array.from({ length: 60 }, (_, i) => `<i style="height:${22 + 70 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.43))}%"></i>`).join('')}</div>
      <output><b data-segundo>10</b> s</output>
      <button class="extra">Parte icónica <em>1 ficha</em></button>
    </div>
    <div class="pistas">
      <div class="regla">${[1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map((a) => `<span style="left:${x(a)}%">${a}</span>`).join('')}</div>
      <section class="canal activo">
        <h2><i></i>${equipos[0].nombre}<small>6/10, 2 fichas</small></h2>
        <div class="carril">
          ${[...linea, null]
            .map((_, i) => {
              const a = i === 0 ? 0 : x(linea[i - 1].anio);
              const b = i === linea.length ? 100 : x(linea[i].anio);
              return `<button class="hueco" data-hueco="${i}" aria-pressed="false" aria-label="${textoHueco(i)}" style="left:${a}%;width:${b - a}%"></button>`;
            })
            .join('')}
          ${linea.map((c) => `<span class="marca" style="left:${x(c.anio)}%"><b>${c.anio}</b><small>${c.titulo}</small></span>`).join('')}
        </div>
      </section>
      ${equipos
        .slice(1)
        .map(
          (e) => `<section class="canal" style="--equipo:${e.color}"><h2><i></i>${e.nombre}<small>${e.cartas}/10, ${e.fichas} fichas</small></h2>
          <div class="carril">${otras[e.nombre].map((a) => `<span class="marca" style="left:${x(a)}%"><b>${a}</b></span>`).join('')}</div></section>`,
        )
        .join('')}
    </div>
    <div class="inspector">
      ${campos()}
      <p data-eleccion></p>
      <button class="principal" data-confirmar>Confirmar posición</button>
    </div>
  </main>`;

/* 3. Concurso: una sola pregunta en pantalla y las posiciones como respuestas. */
const concurso = () => `
  <main class="concurso" style="--equipo:${equipos[0].color}">
    <header><h1>${equipos[0].nombre}</h1><p><b>6</b> de 10 cartas</p><p><b>2</b> fichas</p></header>
    <section class="pregunta">
      <button class="bocina" data-escuchar data-progreso><b data-segundo>10</b><span data-rotulo>Escuchar</span></button>
      <h2>¿Dónde cae?</h2>
    </section>
    <section class="opciones">${[...linea, null]
      .map((_, i) => `<button class="hueco" data-hueco="${i}" aria-pressed="false">${textoHueco(i)}</button>`)
      .join('')}</section>
    <footer>${campos()}<button class="principal" data-confirmar>Confirmar posición</button></footer>
    <ul class="rivales">${equipos
      .slice(1)
      .map((e) => `<li style="--equipo:${e.color}"><i></i>${e.nombre} <b>${e.cartas}</b></li>`)
      .join('')}</ul>
  </main>`;

const variants = [mesa, estudio, concurso];

/* Selector: cableado de referencia de la skill prototype. */
const stage = document.getElementById('stage');
const picker = document.querySelector('.proto-picker');
const highlight = picker.querySelector('.proto-picker-highlight');
const items = [...picker.querySelectorAll('.proto-picker-item')];
let current = 0;

function moveHighlight() {
  const el = items[current];
  highlight.style.width = el.offsetWidth + 'px';
  highlight.style.transform = `translateX(${el.offsetLeft}px)`;
}
function mount(i) {
  stage.innerHTML = variants[i]();
  pintarProgreso();
  pintarHueco();
}
function setActive(i) {
  if (i < 0 || i >= variants.length) return;
  current = i;
  items.forEach((el, j) => {
    el.toggleAttribute('data-active', j === i);
    if (j === i) el.setAttribute('aria-current', 'true');
    else el.removeAttribute('aria-current');
  });
  moveHighlight();
  const url = new URL(location);
  url.searchParams.set('v', i + 1);
  history.replaceState(null, '', url);
  mount(i);
}
items.forEach((el, i) => el.addEventListener('click', () => setActive(i)));
window.addEventListener('resize', moveHighlight);
document.addEventListener('keydown', (e) => {
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const num = parseInt(e.key, 10);
  if (num >= 1 && num <= variants.length) setActive(num - 1);
  else if (e.key === 'ArrowRight') setActive((current + 1) % variants.length);
  else if (e.key === 'ArrowLeft') setActive((current - 1 + variants.length) % variants.length);
});
stage.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.matches('[data-escuchar], .extra')) escuchar();
  else if (b.dataset.hueco !== undefined && !estado.confirmado) {
    estado.hueco = Number(b.dataset.hueco);
    pintarHueco();
  } else if (b.matches('[data-confirmar]')) {
    estado.confirmado = true;
    if (estado.sonando) parar();
    pintarHueco();
  }
});
setActive((parseInt(new URLSearchParams(location.search).get('v'), 10) || 1) - 1);
requestAnimationFrame(() => requestAnimationFrame(() => picker.setAttribute('data-ready', '')));
