// ===== CONFIG =====
const loginData = { "Coordinador": "1234" }; // cambiar si quieres
const WEBAPP = 'https://script.google.com/macros/s/AKfycbyKLUgW8C9gqiJz6U2eYJ_xa2bjqVdRjNxaPQhfxfqkvevinwiMbxf4biuU8S7EsBQ2Rg/exec'; // <-- reemplaza esto con tu Google Apps Script

// ===== ESTADO LOCAL =====
let registrosAsistencia = []; // {nombre, dia, fechaISO, turno, entrada, salida, horas, esFestivo}
let registrosProd = []; // {linea, personas, estibas, meta, productividad, cumple}

// CHART instances
let chartHoras, chartExtras, chartProd;

// ===== FESTIVOS COLOMBIA (ejemplo) =====
const festivosColombia = [
  '2025-01-01','2025-01-06','2025-03-24','2025-04-17','2025-04-18',
  '2025-05-01','2025-06-23','2025-07-07','2025-07-20','2025-08-07',
  '2025-08-18','2025-10-13','2025-11-03','2025-11-17','2025-12-08','2025-12-25'
];

// ===== UTIL =====
function normalizeText(s){
  if(!s) return '';
  return s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// ===== INICIALIZACIÓN UI =====
document.addEventListener('DOMContentLoaded', () => {
  updateTableAsistencia();
  updateTableProd();
  setTab('asistencia');
  prepareCharts();
  inicializarCalendario(); // inicializa calendario y sincronización
});

// ===== LOGIN / PANEL =====
function login(){
  const u = document.getElementById('usuario').value.trim();
  const p = document.getElementById('password').value.trim();
  const err = document.getElementById('error');
  if (loginData[u] && loginData[u] === p){
    document.getElementById('panel-login').classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    err.innerText = '';
  } else {
    err.innerText = 'Usuario o contraseña incorrectos';
  }
}
function logout(){
  document.getElementById('panel-login').classList.remove('hidden');
  document.getElementById('app').classList.add('hidden');
}

// ===== TABS =====
function setTab(id){
  document.querySelectorAll('.tab').forEach(t=>t.classList.remove('active'));
  document.querySelectorAll('.tabcontent').forEach(c=>c.classList.add('hidden'));
  const button = document.querySelector(`[onclick="setTab('${id}')"]`);
  if(button) button.classList.add('active');
  const el = document.getElementById(id);
  if(el) el.classList.remove('hidden');
}

// ===== CALENDARIO + DÍA SINCRONIZADO =====
function inicializarCalendario(){
  const fechaInput = document.getElementById('fecha');
  const botones = Array.from(document.querySelectorAll('.week-selector .day'));
  if(!fechaInput || botones.length === 0) return;

  // array con nombres exactos usados en data-day (tal como en el HTML)
  const labelDays = botones.map(b => b.dataset.day); 
  const labelIndex = {};
  labelDays.forEach((d, i) => (labelIndex[normalizeText(d)] = i)); // ✅ FIX

  // inicializar con fecha de hoy
  const hoy = new Date();
  fechaInput.value = hoy.toISOString().split('T')[0];
  actualizarDiaSemana(); 

  // cuando cambia la fecha -> marca día correcto y marca festivo
  fechaInput.addEventListener('change', () => {
    actualizarDiaSemana();
  });

  // cuando se hace click en un botón día -> actualizar fecha (semana actual)
  botones.forEach((btn, index) => {
    btn.addEventListener('click', () => {
      botones.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      const hoy = new Date();
      const todayWeekday = hoy.getDay(); // 0=Domingo,1=Lunes...
      const todayIndex = (todayWeekday + 6) % 7; // mapea lunes=0
      const diff = index - todayIndex;
      const nueva = new Date(hoy);
      nueva.setDate(hoy.getDate() + diff);
      document.getElementById('fecha').value = nueva.toISOString().split('T')[0];
      actualizarFestivo(); 
    });
  });
}

function actualizarDiaSemana(){
  const fechaInput = document.getElementById('fecha');
  const val = fechaInput.value;
  if(!val) return;
  const fecha = new Date(val + 'T00:00:00');
  if (isNaN(fecha)) return;

  const jsDay = fecha.getDay(); 
  const targetIndex = (jsDay === 0) ? 6 : jsDay - 1;

  const botones = Array.from(document.querySelectorAll('.week-selector .day'));
  botones.forEach(b => b.classList.remove('active'));
  if (botones[targetIndex]) botones[targetIndex].classList.add('active');

  actualizarFestivo();
}

function actualizarFestivo(){
  const fecha = document.getElementById('fecha').value;
  const esFestivo = festivosColombia.includes(fecha);
  const checkbox = document.getElementById('esFestivo');
  if(checkbox) checkbox.checked = esFestivo;

  const activo = document.querySelector('.week-selector .day.active');
  if(activo){
    if(esFestivo) activo.classList.add('festivo');
    else activo.classList.remove('festivo');
  }
}

// ===== ASISTENCIA =====
function registrarEntrada(){
  const nombre = document.getElementById('nombre').value.trim();
  const diaActivo = document.querySelector('.week-selector .day.active');
  const dia = diaActivo ? diaActivo.dataset.day : null;
  const turno = document.getElementById('turno').value;
  const esFestivo = document.getElementById('esFestivo').checked;

  if(!nombre || !dia) return alert('Ingrese nombre y seleccione un día.');

  const ahora = new Date();
  const entrada = ahora.toTimeString().split(' ')[0];
  const fechaISO = document.getElementById('fecha').value || ahora.toISOString().split('T')[0];

  registrosAsistencia.push({ nombre, dia, fechaISO, turno, entrada, salida:'', horas:0, esFestivo });
  updateTableAsistencia();
  document.getElementById('nombre').value = '';
}

function registrarSalidaSeleccion(){
  const nombre = document.getElementById('nombre').value.trim();
  const diaActivo = document.querySelector('.week-selector .day.active');
  const dia = diaActivo ? diaActivo.dataset.day : null;
  if(!nombre || !dia) return alert('Para registrar salida: escribe nombre y elige día.');

  for(let i = registrosAsistencia.length - 1; i >= 0; i--){
    const r = registrosAsistencia[i];
    if(r.nombre === nombre && r.dia === dia && !r.salida){
      const ahora = new Date();
      r.salida = ahora.toTimeString().split(' ')[0];
      r.horas = calcularHoras(r.entrada, r.salida);
      updateTableAsistencia();
      return;
    }
  }
  alert('No se encontró entrada pendiente para ese nombre y día.');
}

function calcularHoras(entrada, salida){
  const [h1,m1,s1] = entrada.split(':').map(Number);
  const [h2,m2,s2] = salida.split(':').map(Number);
  let horas = (h2 + m2/60 + s2/3600) - (h1 + m1/60 + s1/3600);
  if(horas < 0) horas += 24;
  return parseFloat(horas.toFixed(2));
}

function updateTableAsistencia(){
  const tbody = document.querySelector('#tablaAsistencia tbody');
  if(!tbody) return;
  tbody.innerHTML = '';
  registrosAsistencia.forEach(r => {
    const row = document.createElement('tr');
    row.innerHTML = `
      <td>${r.nombre}</td>
      <td>${r.dia}</td>
      <td>${r.turno}</td>
      <td>${r.entrada}</td>
      <td>${r.salida || '-'}</td>
      <td>${r.horas || '-'}</td>
      <td>${r.esFestivo ? 'Sí' : 'No'}</td>`;
    tbody.appendChild(row);
  });
}

async function finalizarTurno(){
  if(registrosAsistencia.length === 0) return alert('No hay registros para enviar.');
  if(!confirm('Enviar registros al CONTROL MALLA GENERAL?')) return;

  try {
    const res = await fetch(WEBAPP, {
      method: 'POST',
      body: JSON.stringify({ tipo:'asistencia', registros: registrosAsistencia }),
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    alert(data.status || 'Enviado correctamente');
    registrosAsistencia = [];
    updateTableAsistencia();
    refreshDashboard();
  } catch(err){
    alert('Error al enviar: ' + err);
  }
}

function limpiarLocal(){
  if(confirm('Limpiar registros locales (no enviados)?')){
    registrosAsistencia = [];
    updateTableAsistencia();
  }
}

// ===== PRODUCTIVIDAD =====
function registrarProductividad(){
  const linea = document.getElementById('linea').value;
  const personas = parseInt(document.getElementById('personas').value);
  const estibas = parseInt(document.getElementById('estibas').value);
  const meta = parseInt(document.getElementById('meta').value);
  if(!personas || !estibas || !meta) return alert('Complete todos los campos.');

  const prod = parseFloat(((estibas/meta)*100).toFixed(1));
  const cumple = estibas >= meta ? 'Cumplida' : 'No cumplida';
  registrosProd.push({ linea, personas, estibas, meta, productividad: prod, cumple });
  updateTableProd();

  document.getElementById('personas').value = '';
  document.getElementById('estibas').value = '';
  document.getElementById('meta').value = '';
}

function updateTableProd(){
  const tbody = document.querySelector('#tablaProductividad tbody');
  if(!tbody) return;
  tbody.innerHTML = '';
  registrosProd.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${r.linea}</td><td>${r.personas}</td><td>${r.estibas}</td><td>${r.meta}</td><td>${r.productividad}%</td><td>${r.cumple}</td>`;
    tbody.appendChild(tr);
  });
}

async function enviarProductividad(){
  if(registrosProd.length === 0) return alert('No hay datos de productividad para enviar.');
  try {
    const res = await fetch(WEBAPP, {
      method: 'POST',
      body: JSON.stringify({ tipo:'maquila', registros: registrosProd }),
      headers: { 'Content-Type': 'application/json' }
    });
    const data = await res.json();
    alert(data.status || 'Productividad enviada');
    registrosProd = [];
    updateTableProd();
    refreshDashboard();
  } catch(err){
    alert('Error al enviar productividad: ' + err);
  }
}

// ===== DASHBOARD & GRÁFICOS =====
function prepareCharts(){
  const ctxHoras = document.getElementById('chartHoras')?.getContext('2d');
  if(ctxHoras){
    chartHoras = new Chart(ctxHoras, {
      type: 'bar',
      data: { labels: ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'], datasets: [{ label:'Horas', data:[0,0,0,0,0,0,0], backgroundColor:'#00d1ff' }] },
      options: { responsive:true, plugins:{legend:{display:false}}}
    });
  }

  const ctxExtras = document.getElementById('chartExtras')?.getContext('2d');
  if(ctxExtras){
    chartExtras = new Chart(ctxExtras, {
      type:'doughnut',
      data:{labels:['Extras','Dominicales','Festivas'], datasets:[{data:[0,0,0], backgroundColor:['#ff7b7b','#ffd166','#8adf8a']}]},
      options:{responsive:true}
    });
  }

  const ctxProd = document.getElementById('chartProd')?.getContext('2d');
  if(ctxProd){
    chartProd = new Chart(ctxProd, {
      type:'bar',
      data:{labels:[], datasets:[{label:'% Prod.', data:[], backgroundColor:'#7b61ff'}]},
      options:{responsive:true, scales:{y:{beginAtZero:true, max:150}}}
    });
  }

  refreshDashboard();
}

async function refreshDashboard(){
  const dias = ['Lunes','Martes','Miercoles','Jueves','Viernes','Sabado','Domingo'];
  const horasPorDia = dias.map(d => registrosAsistencia.filter(r=> normalizeText(r.dia) === normalizeText(d)).reduce((s,x)=>s + (parseFloat(x.horas)||0), 0));
  const extras = registrosAsistencia.reduce((s,r)=> s + ((r.horas && r.horas>8)? r.horas-8:0),0);
  const dominicales = registrosAsistencia.filter(r=> normalizeText(r.dia) === normalizeText('Domingo')).reduce((s,x)=>s + (parseFloat(x.horas)||0), 0);
  const festivas = registrosAsistencia.filter(r=> r.esFestivo).reduce((s,x)=>s + (parseFloat(x.horas)||0), 0);

  if(chartHoras) { chartHoras.data.datasets[0].data = horasPorDia.map(v => parseFloat(v.toFixed(2))); chartHoras.update(); }
  if(chartExtras) { chartExtras.data.datasets[0].data = [parseFloat(extras.toFixed(2)), parseFloat(dominicales.toFixed(2)), parseFloat(festivas.toFixed(2))]; chartExtras.update(); }

  const lines = [...new Set(registrosProd.map(p=>p.linea))].sort();
  if(chartProd){ chartProd.data.labels = lines; chartProd.data.datasets[0].data = lines.map(l=>{
    const items = registrosProd.filter(p=>p.linea===l);
    if(items.length===0) return 0;
    const avg = items.reduce((s,i)=>s + parseFloat(i.productividad),0)/items.length;
    return parseFloat(avg.toFixed(1));
  }); chartProd.update(); }

  const resumen = document.getElementById('resumenSemanal');
  if(resumen){
    resumen.innerHTML = `
      <p><strong>Total horas semana (local):</strong> ${horasPorDia.reduce((a,b)=>a+b,0).toFixed(2)}</p>
      <p><strong>Horas extras (aprox):</strong> ${extras.toFixed(2)}</p>
      <p><strong>Horas dominicales:</strong> ${dominicales.toFixed(2)}</p>
      <p><strong>Horas festivas:</strong> ${festivas.toFixed(2)}</p>
      <p><strong>Promedio productividad por línea:</strong> ${lines.map(l=>`${l}: ${chartProd?.data?.datasets[0]?.data[chartProd.data.labels.indexOf(l)] || 0}%`).join(' | ')}</p>
    `;
  }
}

// ===== EXPORT PDF =====
async function exportPDF(){
  const dashboard = document.querySelector('#dashboard .grids');
  if(!dashboard) return alert('No se encontró el dashboard.');

  const clone = dashboard.cloneNode(true);
  clone.style.background = '#fff';
  clone.style.color = '#000';
  clone.style.padding = '16px';
  document.body.appendChild(clone);
  try {
    const canvas = await html2canvas(clone, { scale: 2, useCORS: true });
    const imgData = canvas.toDataURL('image/png');
    const { jsPDF } = window.jspdf;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'px', format: [canvas.width, canvas.height] });
    pdf.addImage(imgData, 'PNG', 0, 0, canvas.width, canvas.height);
    pdf.save(`resumen_semanal_${new Date().toISOString().slice(0,10)}.pdf`);
  } catch(err){
    alert('Error exportando PDF: ' + err);
  } finally {
    document.body.removeChild(clone);
  }
}
