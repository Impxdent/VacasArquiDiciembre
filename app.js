// =========================================================
// CONFIGURACIÓN DE CONEXIÓN
// Cambia MODO_SIMULACION a false cuando tus compañeros te den la IP
// =========================================================
const MODO_SIMULACION = true;
const BROKER_WS_URL = 'ws://192.168.1.100:9001';
const API_BASE_URL  = 'http://192.168.1.100:5000';

if (!MODO_SIMULACION) {
  document.getElementById('sim-panel').style.display = 'none';
}

const appState = {
  global: 'NORMAL',
  gas: 'GAS_NORMAL',
  luces: { modo: 'AUTOMATICO', on: false },
  ventilador: { modo: 'AUTOMATICO', on: false }
};

// =========================================================
// 1. REGLAS ESTRICTAS DE BLOQUEO EN UI (Sección 13.3)
// =========================================================
function aplicarReglasBloqueo() {
  // Iluminación: bloqueada en AUTOMATICO
  const btnLuces = document.getElementById('btn-luces');
  btnLuces.disabled = (appState.luces.modo === 'AUTOMATICO');
  btnLuces.textContent = appState.luces.on ? 'Apagar' : 'Encender';
  btnLuces.className = appState.luces.on ? 'btn-power' : 'btn-power off';

  // Ventilación: bloqueada en AUTOMATICO o en EMERGENCIA
  const btnVent = document.getElementById('btn-vent');
  const bloqueadoEmergencia = (appState.global === 'EMERGENCIA' || appState.gas === 'GAS_EMERGENCIA');
  btnVent.disabled = (appState.ventilador.modo === 'AUTOMATICO' || bloqueadoEmergencia);
  btnVent.textContent = appState.ventilador.on ? 'Apagar' : 'Encender';
  btnVent.className = appState.ventilador.on ? 'btn-power' : 'btn-power off';
}

// =========================================================
// 2. CONEXIÓN MQTT Y API MONGODB (Producción)
// =========================================================
let mqttClient = null;

if (!MODO_SIMULACION) {
  mqttClient = mqtt.connect(BROKER_WS_URL);
  
  mqttClient.on('connect', () => {
    mqttClient.subscribe(['casa/sensores/#', 'casa/actuadores/#', 'casa/estado/global']);
  });

  mqttClient.on('message', (topic, msg) => procesarMensajeMQTT(topic, msg.toString()));
  cargarHistoricosMongo();
}

async function cargarHistoricosMongo() {
  try {
    const res = await fetch(`${API_BASE_URL}/api/dashboard-data`);
    const data = await res.json();
    
    // Cargar tablas
    data.events?.forEach(e => agregarFilaTabla('tbl-events', [e.timestamp, e.source, e.status]));
    data.commands?.forEach(c => agregarFilaTabla('tbl-commands', [c.timestamp, c.source, c.status]));
    data.rfid?.forEach(r => agregarFilaTabla('tbl-rfid', [r.timestamp, r.uid, r.status]));
  } catch (err) {
    console.error('Error cargando históricos:', err);
  }
}

function cambiarModo(sub) {
  const nuevo = appState[sub].modo === 'AUTOMATICO' ? 'MANUAL' : 'AUTOMATICO';
  appState[sub].modo = nuevo;
  document.getElementById(sub === 'luces' ? 'modo-luces' : 'modo-vent').textContent = nuevo;
  aplicarReglasBloqueo();

  const payload = JSON.stringify({ subsistema: sub, modo: nuevo });
  if (mqttClient) mqttClient.publish('casa/control/manual', payload);
  agregarFilaTabla('tbl-commands', [horaActual(), sub, `MODO -> ${nuevo}`]);
}

function toggleActuador(sub) {
  appState[sub].on = !appState[sub].on;
  const accion = appState[sub].on ? 'ON' : 'OFF';

  if (sub === 'luces') document.getElementById('state-luces').textContent = accion;
  if (sub === 'ventilador') {
    document.getElementById('state-vent').textContent = appState[sub].on ? 'VENTILACION_MANUAL' : 'VENTILACION_OFF';
  }

  aplicarReglasBloqueo();

  const payload = JSON.stringify({ subsistema: sub, accion });
  if (mqttClient) mqttClient.publish('casa/control/remoto', payload);
  agregarFilaTabla('tbl-commands', [horaActual(), sub, `ACCION -> ${accion}`]);
}

function procesarMensajeMQTT(topic, val) {
  if (topic === 'casa/estado/global') actualizarEstadoGlobal(val);
  if (topic === 'casa/sensores/temperatura') document.getElementById('val-temp').textContent = val;
  if (topic === 'casa/sensores/humedad_ambiente') document.getElementById('val-hum').textContent = val;
  if (topic === 'casa/sensores/gas') document.getElementById('val-gas').textContent = val;
  if (topic === 'casa/sensores/luz') document.getElementById('val-ldr').textContent = val;
  if (topic === 'casa/sensores/nivel_cisterna') document.getElementById('val-cisterna').textContent = val;
  if (topic === 'casa/sensores/nivel_tinaco') document.getElementById('val-tinaco').textContent = val;
  if (topic === 'casa/actuadores/garaje') document.getElementById('state-garaje').textContent = val;
  if (topic === 'casa/actuadores/alarma') document.getElementById('state-alarma').textContent = val;
  
  if (topic === 'casa/actuadores/luces') {
    document.getElementById('state-luces').textContent = val;
    appState.luces.on = (val === 'ON');
    aplicarReglasBloqueo();
  }
  if (topic === 'casa/actuadores/ventilador') {
    document.getElementById('state-vent').textContent = val;
    appState.ventilador.on = !val.includes('OFF');
    aplicarReglasBloqueo();
  }
}

function actualizarEstadoGlobal(estado) {
  appState.global = estado;
  const banner = document.getElementById('global-banner');
  banner.textContent = `ESTADO GLOBAL DE LA CASA: ${estado}`;
  banner.className = `global-banner ${estado}`;
  aplicarReglasBloqueo();
}

// =========================================================
// 3. GRÁFICAS HISTÓRICAS (Chart.js)
// =========================================================
const chartAmbiental = new Chart(document.getElementById('chartAmbiental'), {
  type: 'line',
  data: {
    labels: ['10:00', '10:05', '10:10', '10:15', '10:20'],
    datasets: [
      { label: 'Temp (°C)', data: [23, 24, 24.5, 25, 24.8], borderColor: '#f97316', tension: 0.3 },
      { label: 'Humedad (%)', data: [60, 59, 58, 57, 58], borderColor: '#38bdf8', tension: 0.3 }
    ]
  },
  options: {
    responsive: true,
    plugins: { legend: { labels: { color: '#f8fafc' } } },
    scales: { x: { ticks: { color: '#94a3b8' } }, y: { ticks: { color: '#94a3b8' } } }
  }
});

const chartGasLuz = new Chart(document.getElementById('chartGasLuz'), {
  type: 'line',
  data: {
    labels: ['10:00', '10:05', '10:10', '10:15', '10:20'],
    datasets: [
      { label: 'Gas (MQ)', data: [150, 165, 170, 180, 175], borderColor: '#ef4444', tension: 0.3 },
      { label: 'Luz (LDR)', data: [700, 680, 650, 620, 610], borderColor: '#eab308', tension: 0.3 }
    ]
  },
  options: {
    responsive: true,
    plugins: { legend: { labels: { color: '#f8fafc' } } },
    scales: { x: { ticks: { color: '#94a3b8' } }, y: { ticks: { color: '#94a3b8' } } }
  }
});

// =========================================================
// 4. SIMULADOR PARA PRUEBAS EN IPAD
// =========================================================
function horaActual() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function agregarFilaTabla(idTabla, celdas) {
  const tbody = document.getElementById(idTabla);
  const tr = document.createElement('tr');
  tr.innerHTML = celdas.map(c => `<td>${c}</td>`).join('');
  tbody.prepend(tr);
}

function simularEstado(tipo) {
  actualizarEstadoGlobal(tipo);
  if (tipo === 'EMERGENCIA') {
    appState.gas = 'GAS_EMERGENCIA';
    appState.ventilador.on = true;
    document.getElementById('val-gas').textContent = '645';
    document.getElementById('state-gas').textContent = 'GAS_EMERGENCIA';
    document.getElementById('state-gas').className = 'badge danger';
    document.getElementById('state-vent').textContent = 'VENTILACION_EMERGENCIA';
    document.getElementById('state-alarma').textContent = 'ALARMA_ON';
    agregarFilaTabla('tbl-events', [horaActual(), 'evaluar_gas.s', 'EMERGENCIA: Gas >= 600']);
  } else {
    appState.gas = 'GAS_NORMAL';
    document.getElementById('val-gas').textContent = '190';
    document.getElementById('state-gas').textContent = 'GAS_NORMAL';
    document.getElementById('state-gas').className = 'badge ok';
    document.getElementById('state-alarma').textContent = 'ALARMA_OFF';
    agregarFilaTabla('tbl-events', [horaActual(), 'Sistema', `Estado -> ${tipo}`]);
  }
  aplicarReglasBloqueo();
}

function simularLectura() {
  const t = (22 + Math.random() * 6).toFixed(1);
  const h = Math.floor(50 + Math.random() * 20);
  const g = Math.floor(150 + Math.random() * 150);
  const l = Math.floor(300 + Math.random() * 500);
  
  document.getElementById('val-temp').textContent = t;
  document.getElementById('val-hum').textContent = h;
  document.getElementById('val-gas').textContent = g;
  document.getElementById('val-ldr').textContent = l;

  const hora = horaActual();
  chartAmbiental.data.labels.push(hora);
  chartAmbiental.data.datasets[0].data.push(t);
  chartAmbiental.data.datasets[1].data.push(h);
  chartAmbiental.update();

  chartGasLuz.data.labels.push(hora);
  chartGasLuz.data.datasets[0].data.push(g);
  chartGasLuz.data.datasets[1].data.push(l);
  chartGasLuz.update();
}

function simularRFID() {
  const ok = Math.random() > 0.3;
  agregarFilaTabla('tbl-rfid', [
    horaActual(),
    ok ? 'A1:B2:C3:D4 (Juan)' : '99:88:77:66 (Desconocido)',
    ok ? 'ACCESO_CONCEDIDO' : 'ACCESO_DENEGADO'
  ]);
  if (ok) document.getElementById('state-garaje').textContent = 'Abierto';
}

// Datos iniciales de ejemplo
agregarFilaTabla('tbl-events', ['10:15:00', 'control_bomba.s', 'Bomba activada (Tinaco vacío)']);
agregarFilaTabla('tbl-commands', ['10:12:10', 'luces', 'MODO -> AUTOMATICO']);
agregarFilaTabla('tbl-rfid', ['10:05:44', 'A1:B2:C3:D4 (Admin)', 'ACCESO_CONCEDIDO']);